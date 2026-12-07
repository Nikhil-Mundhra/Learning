/** Native Web Serial input at the same 9600 baud as ThreeButtonTest.ino. */
(function () {
  window.createSerialController = function ({ onLine, onState, onDisconnect, onError, onData = () => {} }) {
    let port = null;
    let reader = null;
    let readTask = null;
    let connecting = false;
    let closing = false;
    let connectionState = "disconnected";
    let receiveTimer = null;

    function reportState(state) {
      if (state === connectionState) return;
      connectionState = state;
      onState(state);
    }

    function waitForButtonData() {
      clearTimeout(receiveTimer);
      receiveTimer = setTimeout(() => {
        if (!port || closing) return;
        reportState("silent");
        onDisconnect(); // Do not keep a physical pause latched if the board stops sending.
      }, 3500);
    }

    async function readLines(openedPort) {
      const decoder = new TextDecoder();
      let pending = "";
      let localReader = null;
      let byob = false;
      try {
        try {
          localReader = openedPort.readable.getReader({ mode: "byob" });
          byob = true;
        } catch (_) {
          localReader = openedPort.readable.getReader();
        }
        reader = localReader;
        while (!closing && port === openedPort) {
          const { value, done } = byob
            ? await localReader.read(new Uint8Array(64))
            : await localReader.read();
          if (done) break;
          pending += decoder.decode(value, { stream: true });
          let newline;
          while ((newline = pending.indexOf("\n")) !== -1) {
            const line = pending.slice(0, newline).trim();
            pending = pending.slice(newline + 1);
            if (line.length <= 256) {
              const recognized = onLine(line) === true;
              onData(line, recognized);
              if (recognized) {
                reportState("receiving");
                waitForButtonData();
              }
            }
          }
          if (pending.length > 256) pending = "";
        }
      } catch (error) {
        if (!closing) onError(`Controller connection lost: ${error.message}`);
      } finally {
        clearTimeout(receiveTimer);
        localReader?.releaseLock();
        if (reader === localReader) reader = null;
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
      if (!port || closing) return;
      closing = true;
      try { await reader?.cancel(); } catch (_) { /* Read loop handles disconnect errors. */ }
      await readTask;
    }

    async function connect() {
      if (port || connecting) return;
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
        // Match Serial Monitor's asserted USB control lines on Uno adapters.
        if (typeof selected.setSignals === "function") {
          await selected.setSignals({ dataTerminalReady: true, requestToSend: true });
        }
        port = selected;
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

    return {
      connect,
      disconnect,
      toggle: () => port ? disconnect() : connect(),
      isConnected: () => port !== null && !closing,
    };
  };
})();
