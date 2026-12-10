/** Native Web Serial input at the same 9600 baud as ThreeButtonTest.ino. */
(function () {
  window.createSerialController = function ({ onLine, onState, onDisconnect, onError, onData = () => {} }) {
    let port = null;
    let bridgeSource = null;
    let writer = null;
    const encoder = new TextEncoder();
    let reader = null;
    let readTask = null;
    let connecting = false;
    let closing = false;
    let connectionState = "disconnected";
    let receiveTimer = null;

    function isLocalBridgeAvailable() {
      return typeof EventSource === "function"
        && typeof location !== "undefined"
        && (location.hostname === "127.0.0.1" || location.hostname === "localhost");
    }

    function reportState(state) {
      if (state === connectionState) return;
      connectionState = state;
      onState(state);
    }

    function waitForButtonData() {
      clearTimeout(receiveTimer);
      receiveTimer = setTimeout(() => {
        if ((!port && !bridgeSource) || closing) return;
        reportState("silent");
        onDisconnect(); // Do not keep a physical pause latched if the board stops sending.
      }, 3500);
    }

    function handleIncomingLine(line) {
      if (line.length > 256) return;
      const recognized = onLine(line) === true;
      onData(line, recognized);
      if (recognized) {
        reportState("receiving");
        waitForButtonData();
      }
    }

    async function readLines(openedPort) {
      const decoder = new TextDecoder();
      let pending = "";
      let localReader = null;
      try {
        localReader = openedPort.readable.getReader();
        reader = localReader;
        await new Promise((resolve, reject) => {
          function next() {
            if (closing || port !== openedPort) { resolve(); return; }
            localReader.read().then(({ value, done }) => {
              if (done) { resolve(); return; }
              pending += decoder.decode(value, { stream: true });
              const lines = pending.split("\n");
              pending = lines.pop();
              for (let i = 0; i < lines.length; i++) {
                handleIncomingLine(lines[i].trim());
              }
              if (pending.length > 256) pending = "";
              next();
            }, reject);
          }
          next();
        });
      } catch (error) {
        if (!closing) onError(`Controller connection lost: ${error.message}`);
      } finally {
        clearTimeout(receiveTimer);
        localReader?.releaseLock();
        if (reader === localReader) reader = null;
        try { writer?.releaseLock(); } catch (_) { /* Already released. */ }
        writer = null;
        onDisconnect(); // Releases a held physical pause on unplug/read failure.
        try { await openedPort.close(); } catch (_) { /* Port may already be unplugged. */ }
        if (port === openedPort) {
          port = null;
          closing = false;
          reportState("disconnected");
        }
      }
    }

    async function disconnect() {
      if (bridgeSource) {
        clearTimeout(receiveTimer);
        bridgeSource.close();
        bridgeSource = null;
        closing = false;
        onDisconnect();
        reportState("disconnected");
        return;
      }
      if (!port || closing) return;
      closing = true;
      try { await reader?.cancel(); } catch (_) { /* Read loop handles disconnect errors. */ }
      await readTask;
    }

    function connectLocalBridge() {
      return new Promise((resolve) => {
        const es = new EventSource("/serial-stream");
        let settled = false;
        es.onopen = () => {
          if (settled) return;
          settled = true;
          bridgeSource = es;
          connecting = false;
          closing = false;
          reportState("connected");
          waitForButtonData();
          resolve(true);
        };
        es.onmessage = (event) => {
          handleIncomingLine(String(event.data || "").trim());
        };
        es.onerror = () => {
          if (!settled) {
            settled = true;
            es.close();
            resolve(false);
            return;
          }
          clearTimeout(receiveTimer);
          es.close();
          if (bridgeSource === es) bridgeSource = null;
          onDisconnect();
          reportState("disconnected");
          onError("Controller connection lost. Close Arduino Serial Monitor and reconnect.");
        };
      });
    }

    async function connect() {
      if (port || bridgeSource || connecting) return;
      if (isLocalBridgeAvailable()) {
        connecting = true;
        reportState("connecting");
        const ok = await connectLocalBridge();
        if (ok) return;
        connecting = false;
        reportState("disconnected");
      }
      if (!navigator.serial) {
        onError("Use Chrome or Edge on localhost/HTTPS to connect the USB controller.");
        return;
      }
      connecting = true;
      reportState("connecting");
      let selected = null;
      let opened = false;
      try {
        selected = await navigator.serial.requestPort();
        await selected.open({ baudRate: 9600 });
        opened = true;
        port = selected;
        try { writer = selected.writable ? selected.writable.getWriter() : null; } catch (_) { writer = null; }
        connecting = false;
        closing = false;
        reportState("connected");
        waitForButtonData();
        readTask = readLines(selected);
      } catch (error) {
        if (opened && !port) {
          try { await selected.close(); } catch (_) { /* Failed initialization: release port. */ }
        }
        connecting = false;
        reportState("disconnected");
        if (error.name !== "NotFoundError") {
          onError("Could not open the controller. Close Arduino Serial Monitor and try again.");
        }
      }
    }

    navigator.serial?.addEventListener("disconnect", (event) => {
      if ((event.port || event.target) === port) void disconnect();
    });

    // Fire-and-forget line to the Arduino (used for the piezo). Never throws.
    function send(text) {
      const line = String(text).replace(/[\r\n]/g, "") + "\n";
      if (bridgeSource) {
        fetch("/serial-write", { method: "POST", body: line, keepalive: true }).catch(() => {});
      } else if (writer) {
        writer.write(encoder.encode(line)).catch(() => {});
      }
    }

    return {
      connect,
      disconnect,
      send,
      toggle: () => (port || bridgeSource) ? disconnect() : connect(),
      isConnected: () => (port !== null || bridgeSource !== null) && !closing,
    };
  };
})();
