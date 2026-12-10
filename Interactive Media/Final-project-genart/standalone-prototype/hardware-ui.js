/**
 * Hardware Bridge, DOM HUD Controller & Gesture Instrument
 *
 * Isolates:
 *   - 3-button mode cycle / palette switch / hold-to-pause HardwareBridge
 *   - User Mode / Dev Mode HUD synchronization & accessible Popover toast notifications
 *   - Optional three-voice-family gesture sound engine
 */

(function () {
  const TOOL_LABELS = { flow: "FLOW", voronoi: "VORONOI", waves: "WAVES" };
  const TOOL_PREVIEW_IMAGES = {
    flow: "mode-flow.jpg",
    voronoi: "mode-voronoi.jpg",
    waves: "mode-waves.jpg",
  };
  const TOOL_PREVIEW_FALLBACKS = {
    "flow": "data:image/jpeg;base64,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",
    "voronoi": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAsKADAAQAAAABAAAArwAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgArwCwAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMAAgICAgICAwICAwQDAwMEBQQEBAQFBgUFBQUFBggGBgYGBgYICAgICAgICAkJCQkJCQsLCwsLDAwMDAwMDAwMDP/bAEMBAgICAwMDBQMDBQwIBwgMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDP/dAAQAC//aAAwDAQACEQMRAD8A+M4YJ7hxHbxtIx6BQSa2dW3Wgh0ngfZB+8A7yvy+fp0/Cucs9T1zWL+GzhnMas4JSPEUaqvJLbccAdc1va3GY9VuRkMHcurDoytyCPrXz1WDi0pM/rHC1/azemiM4En8KkHSowKkHShs9KJuaLhhewk/ftXIHqUKt/SqY6cVc8P4OprGf+Wscsf/AH0hqoBjg1l9po6qHUfzXQaLfRDdpd422G4OUc/8s5ein6Hoa58dKhc9aU4Ka5Wby0VzsJoZLeVoJhtdDgioqlsbr+17HDHN5ZqA3rJCOA3uU6H2qEnFeZKLi+VnRTqKcbgSBUDyZ+lI79aLeCS8nWCPALHknoo7sT2AHWrSsTUqJFizt0m33FySlrAA0rjrz0UepJ4ArG1C/l1C48x8KiAJGgHCoOgH9at6tfRSbbCzP+jQEjcBjzn7yN/7L6CsWuqlC3vPc50r+8zsYbib+zLK/gZkkgLW7sp9PmXP4HH4VJJPp+pBVu4xazcDz4h8re7p/UVmaGwmt76wOcmMXCD/AGovvf8AjpP5VGeK55Rak7G1JJq3YXUdMurECQ7ZYW+7LEdyH8ex9jWNrUnl6Faw957mSQ+4RQo/Dk1u29/cWTl4G4P3lIDKw9GU8Gs/xOBqWnW+o2sSQraZimiToDIxYSAHoD09q6sPL34qR5+YuXs7HA8ngck13Wj6Y+gbNQuVxfsA0K94Qf42H94joO3Wm6HYR6Ui6pfRh7lhutoX6J6SuP8A0EfjViWWSaRpZWLu5yzHkkmunEYi7dOO3U58DgeZ+0qbdEaR1OO6G3VoEuhgjePklGe+5ep+oNGn6Xp0t/E9ndqFcOskVx8jBWUqcN91uD7Vis2KrOe9csYvaLsejXpQkmtj/9D5AtLT+xrAwHi8ulBn9Y4+oj+p6n8q0bkG+0qOdVzJZfupCO8bHKE/Q5H5Vk+Y8rvJISzOcknqTXTaO8VlYXN1dp5kV0Ra7eh2/edh7rxivmak3fne9z+vqWHjSp8kdzlewqQdKtX9k1jP5ed8bAPG46Mh6EfyPvVUdK0VmrmqNPRpfJ1azf8A6bID9CcH9DUlxH5dxLH/AHZGH5HFZMchjmSQHGxgc/Q10OrgDVLr0MrN/wB9c/1qJK0kb4d+80Z7HAqq5qV2rZ0LSlvJGvrwH7HAfnxwXfGVQfXv6CiUlGLlI2m+iNbw5bNpSDW5ADcOGW2Q9gRgyMDwRjgA8Gtxhp+qyKkkYtJ3IAeIfuyT/eTtn2qlcXElzKZZOpwABwABwAB6AU6yUteQKOpkUfqK8arUc5c51U6HLG3Ulk0XTLaR4bu7d3jYqRFHxkHHViP5U82unyWM9lprvbTyjmSUgiVR/wAssj7uTznv0rQ1mKCe4n1CxyYjKyyKesb5PB9j1BrCqY1JOzuONGElc426tbiyna2ukaKROqtwag6D/wCvXobNbX8K2epjKA/LMozJH+Pdfb8qx18IXwkEk8scVo3Kzk5Dj/ZUck+oxxXoU8TFq83YxlFxdmYWj3n2HVLac/c3hH90f5WH5GtbULeSyu5raQEGJ2Tnvg4z+NdFbW2kaXg2EP2iYf8ALe4AOD6qnQfjmtNdUuWhvLm7KziK3kcGVFb5uickeprnqYqMprlQRhOKlNqx52I5pm2xIzn2BNdJ4esNQi1FHmtd1u6urrMAEb5SVBBxn5gMe9c3JrurP/y8NGPSMBB/47WVLc3Dt5jSOzDkFmJOR35rr9jJpps5ql5J3Ne4lmnmeW4JMjMSxPXNV2OBWq0661aNfKALyAf6SijG5OglH8m/OsN2zRFdGdcKqcboazVXds05m7VXZq6II5qlU//R+OEyeB1PSui1T9wINOB4toxv548x/mf+g/CqGiRRteieYZit1Mz/APAfuj8TgVBNK0sjyvyzsWP1PNfLvWVux/ZMfiv2NO0kjvYTpVywUk7rZ2OAkh6qT/dfp7HmsaSN4XaGRSroSrA9QRTSRWvKw1a084c3luuJB3kjHRvqvQ+1Wly+hlUaTujn3PFdVqx33Ecq8iaCGT84xWZp+ki6ja7vH8i2Tv8AxSH+6g7/AF7V0kmtXJVIrZUgiiQRphVLhVGBliMk0q01dKPQvDRk5OSWhl6fo17qU6xpG6Q9ZJip2oo6sT7CuuneEJHaWi7LeAbUHQt6u3u1c9Fq2oxzJcee7Mp6MxKkdwR0wa6WX7NeQi/sBhOBLH3jfv8A8BPY1wYqUm1fY9GlHllzSKVaWjjdqtqAM4lU/lzWUzgVf0R8aksnHyJI/wBNqE1yNXTZtOejK9pqBs72SVx5kMrMJY+zoTk/j3Bq7e2ogKSwnfbzjfE/qPQ/7Q6EVz1a+m6hFGrafef8e0xHzd4n6Bx/UdxVyh1QX5dURFgK2g/naJEc8wzuuPZ1DD+RrEvIJbSdoZMHHRhyGB6MD6GtLTXD6XfxnqjRSj8yp/nWU1eNxOpqmVycU2/k8rw/dtxmeWKEfQEu2P8AvkVEz8cVT8QOY9KsIM/655pyPYYRSfyNXQp3nEMTP3bI45iRVdzzT2bFVnPFe7FXPLqyJ7W/nsLlLq3OGQ9D0YHqpHcEda3b9IJI01Gx/wCPafqveJ/4oz/MeorkWbGavaTqgsZWiuQXtJxtmQfow91qp07+8tziWIcJXJmYAkVWdqvahbNZy7AQ8bjfHIOjIehH9aynbHWiCT1RpOomro//0vlGPNpo+ejXz/j5cf8AQt/KstiAK0dWlia7MFu2YLZRDGexC9SPqcmsh37V8zDVX7n9jJ8sdRGar+ieYdXtRESpMgyR/d6tn8Kyi1bvh0bZ7m9P/LtbuR/vP8i/zrWekGznm3J8q6mhfXbXt08hwqAkRqowqr2AFVh6VCvH4VKK5LW0PZikkkh+eM1a0/U5tNuRPEA6kbZIz911PUGqLNxiq7NVKN9GhVJK1jtLlI3iS/s8tbSnA9Ubuje/86l0qWGD7VdXUqQQpbupkfgbnG0D6msDRLqS0Esty23Tm+WcN0b02Du/pj8eKz9ZkOvWKW+iBljtQ0ksDkeZIf8AnoMdcLxjtWMcJzT5Ht3POxWNcINJXZdl1/w7bkgzS3JH/PJMA/i1ZM3jK2QH7FYLn+9MxY/kMCuDxjig9K9iGAordXPFq5liZvWdvTQ62bx7r77QzQlEG1EMSkKuc4Heruk/EO4guGh1G2ha1uB5cxiUhwuchl56ggGuFitp7uVLe3RpJHOFVRkkmvT9G8J2mjFbnVAlzejkQ/eiiP8AtH+Jh6dBU4qGEpQ9+K9Opjh44qrU5aLf36HS3drPbqspVjDIoeOTBwysMg/lWJ4pfbewWmc/Z7aJcf7TDzG/Vq6OPVb6I8SFlJBKNhkOP9k8VU1WztNenku0ZbW9kOSp/wBTIQMcf3T0AHSvBoSUZ3lsfW1Y1FFOWtux52zcVVdqv6hZ3WnzG3vIzE47HuPUHuKy3avbjZ7Hl1Z3I3aqrt2FSswxVVmHNbxiebVkdJpN9HdQ/wBi3jBQSTbSH+CQ/wABP91v0NULmOWCZ4ZlKOhKsp6gisBjzmurin/t2y5x/aFqnI73ES9/95B19RSlT5feWxjDE291n//T+N2bPNQs1DNULtXz0Ef2BOWghaun0tfK0SaX+K5nVB7rENx/UiuSY12s6C3sdPtO6wea3+9KS38sUq7tFIjD+9WXkVBT920cGo80wt61ha57F7Iex7k1ZhtEWA6hfkx2wOBj70hH8KD+vapFgt7O2W/1H+LmGD+KT3Pov8652+v7jUJfNuDnA2qo4VVHQAVrCHNtsedicT9mJPqmqy6k6LtEUEI2xQr91B/Vj3NZ8UskMiyxOUdTkMDgj8aYSOwpCeOldaikrI4ehqzQ22vt8gjtr4Lz/Ck5Hp6OfyNZWmeH9R1W6a2ijMYj/wBbJJwkY7kmqzHuK9V0y7nu/Ddg8j7thliPqSrZBb1OCKyr4idGneKv+hjQwca1ZQvYWwsbDQ4jBpg3ysMSXTD53Hon90fqaf70mRUTPxivDnKU3zS1Z9VSoQox5YKyHF+wqEtmtK10u4uV81yIIByZJOBj2Hf8Km+0WVix+wp5rj/lrKOh9VWp5kvMOdt2iLDaS3dqF1aNWsh0aY7WX/rmeT+HSuVvPClrKxOl3ykHok48tvz5FbNzdT3LmW4dpG9SaovJ+Vb0qlSL91nLVwcJ6y38jjr/AMO6zZDfLbM0fZ0+ZSPqK5yXcuVYYI654r09bmWLmN2Q+xxUtxqEUemT3upRRT4HlwCRRlpT3z6KOTXpUcXO6i43PExeB5IuSkeXW2nXl62IIyV7ueFH1J4rWjTT9CuIrpbk3V3EQwEBKxqfQv398Cqt7qd5fkG4kJUfdQcKPoBWU5r1OVyWp40qel2f/9T4sY4quSe9KzZqInArxEj+t5zJYIjc3MVsoy0rqgH1OK7PVJFk1CbZ9xGEa/7sYCj+Vc/4aQPrCTv922SSc/8AbNSV/wDHsVpfPI2FBZmPQckk1z13eVjoy/eU2BPp+Aq8WtdKiNxer5t0wzDbnouRw8nt6Cmy3MOhgllEt/j5VPKw+7ereg7VyUksk8rSysXdySzE8k0U6blvsPE4q/uwJ7i7nu5mnuGLux5z29h6CoqYOak7CutK2xxoSmtTqY5oKk9CB+let6C76RoFrbSwxu9wzXREgztV8BAPqBmvM9KsG1TU7exBwJXAY+iDlj+Ar1C8lWa4d04QYVB6Iowo/IV5+Yz91U/mdOVUeas5vZfqX11cr0tbf/vir+m3yXV4TNa2+xI5JDhMfdUkfrXL5rW01ilrqE/92DYPrIwH8s15Eoqx79SMbNWM6e6nuW3zOW9B2H0FVSwxmhmxVdmrWMfIUnYHkPWq7N3oZ+p7VWZ66YxsclSpcnhjkup0gi5aRgoH1rnPEuopdXSWNuQbayBjQj+Js/O/4np7Vu3l0ul6XJO2VursGO27bU6SSf8Aso/GvPa9LA0dfaP5Hg4+vzS5FsgPSoHqc9KgevTPNnsf/9X4gZsDNVy2ac7elVycV40Uf1bOfU7Pw1BI1nfSxIXeby7aMDk/MfMf9FGatXV+misYbRlluyMNIOViz2U9296oNqFxo+lR6Pb4SaQmaeQfeHmAARg9sKOfrXPZzWHsuablLYunWkqfItCVneRi8hLM3JJ5JNKDyKYDmlroEmSVIvI5qFafk9KC4skOPrURBdgFBJJ6Dkmty20aV4Ptl9Itnbno0n3n/wBxOp+vA96cusQWCGLSIQjtwbiQBpD/ALvZfwqOe+kdQk9NDd8J6c1kt1fXbxQTtH5MMcrhHw/3nAPPTj8a6D7DdkbkjMg9Uww/TNeTySySOZJGLMepJyadFd3EJzFI6Ef3WIrkrYR1JOTlqdmDxcqMeVK56RKskRxIrKf9oEVoxN5Wh3LkHM08aD6KCx/nXJeH/EertqdvbTXDSRyNtKvhuowOtYLeNvEiM0bXRZAx+RlUrnp0xWKy6pJ2TWhdbOFBq8DrmfP1qs71zUfjab/l7sreb1IBQ/mpFd34XuNH1m1n1KWydPs8iRiMyExuzAk54zwAOM0VsPOhDnmtB0c1p15qlG92U7LTL7Um/wBGjJQdXbhF+rHiumtNL03Tv3k4F7P2H/LJT6+9XJ7qWYbeEjH3UQbVH0Aqr+VeVPEyltoj2KeDW8zjviHvn/sy9YAAxSQcDAGx9wAA9mrzavWvGcXm+G4pO9veD8pUIP6qK8lr6XK582Gj5X/M+VzCnyYmcfP8wqF6mPSoHr0Dgnsf/9b4TY44rT0aKP7Sb65GYbT94QejOPuJ+J6+1YxJYgAcniui1AJZW0GlR/eQeZOfWVh0/wCAjivGk9Ldz+pG22kUJ55bmaS4mO55GLMfc0xTUYNOHBpnQSjrT6s2un3V2C8SYjH3pG4QfVjWmZNI05dsY+3XI/jbiJfoOrH61Ll0Q1JIgs9JurmM3LYht1+9LIdq/h3J+lW1v9O0+PbYQie473EwyFP+wnT8TWPd393esGuZCwHCr0UD2HSqoPalyN/ENNstT3NxdOZLh2kY92Oai5plSVZdwpOaWjOKATL2lSGLVLSQ/wAMyH/x4Vh6nH5WpXUXTZPIMfRjWhE+yaNx/CwP5Go/ESbNcvV/6bMf++uf61dL4vkcmL1sc63evdPCtr9i8K2Knhrp5bph7E7E/Rf1rw8o0kgReWchQPUnivpCWAWaw6eOlnDHBx6xqA365rhzupalGC6v8jr4fo82Jc/5V+f9Mi5pOf8AIo/z1ppcCvmj7ZuxT1uD7T4c1KPvHGkw+sbjP6E14nXvMS/aUuLQ/wDLxbzR4/3kOP1rwbnv1r6PJZXpzj2Z8jnStX5l1QHpUD1PUL+teyjx57H/1/iXR4kQT6pPjZagCNT/AByt90fh1NU3dpHMjnJY5J9zWndQy749EswZfIJ3bBndKfvnjsOg+lTGystN2nUZBNL1+zwtnHtI44H0GTXicyvc/qSGi16mbbWtzduUtkLkcsR0UepPQD61rNDpenIDNIL246mOM/ulPoW/i/DiqN7q9zdxi3QLb26/dhiG1fq3dj7mswU7N7mjbZq3uq3d8ojkbZEv3YkG1B+AqgCetR04VXKlsWvImo6U0U6gY8HNOBqMVIKC0x9Jk+lFJgd6C4jWOOaseJgP7VZx0kihkz67owTVZumKueIhlrCbGPMsouncrlf6VdN+8vmcmJ6DPCdmL7xNp8TjKJMJn/3YhvP8q9nmm8x3kJ5dix/E5rzv4fQbZ9R1A/8ALG28lD/tTMB/6CDXbFq8PN581dR7L8/6R7fD9PkpTm+r/IlZyfaoWeo2f0qJn9682MbHtyqF+yn8q8gkPRZFz9M4NeOarb/ZNTu7bp5U0i/kxr01pDnI4xXFeMYwniC4kX7s6xzD/gaAn9c17OUu1SUe6PAzjXkkcwelQPU56VA9e8jwp7H/0PiW61hpB5NjGLWHuEPzt7u/U/yrJz371HTx0rylFLY/qRIlopozTqS3NLjwc07NRj1p9JvoNMeDUoOah+lPFFyx9PBNMpRwaQ07EoNKaZRQWmNY1d1n5tN0qUckxSIf+Av/APXqg5q/f4fQLJh1jnmQ/QhWFXHSUTlrs7jwrB9k8NLKeDe3DP8A8AiGwfqWrUaSmtD9gs7PTsYNvbRhh6M43t+pqqzetfO13z1ZT7s+lwP7vDwj/WupK0lQs9Rlx1qBn71MaZc6pKX71g+MELNp93/z1tthPvG5H8sVpl6peIMz6Jay4/1Fw8Z9hIoYfqDXfgly1onlZg+an6HD0wRvK6xRKWdztVRyST0Ap5rtvCenC3jfxBOMmNjFaqe8uOXx6ID+Z9q9itWVODkzzKdGVWSpx3Z//9H4LpRUYPan15Z/UhIDTwc1GD2pwNJopMfTwaZnNHWlylElPB+lMznpSj0osWmSg06ogTUgOaVhjgSKdmmUh4FCAaxyOK6TSLX+0rK3sjjA1KLP+6y/MfyFcuxxXoHgRVMGq3B62caTL/vNmMH/AMeqa8uSm59jCS5mo+Zt31z593NL2dyR9M8fpWe0maiL45qFnP514kaZ9E6iSsSs4qIv+FQs+KhaQmtlA551CZpAOlLc/v8AQL+LvE0M4/AlT+hqkXq5p589L217TWsv5oN4/wDQa2grST9DjryvBnLaRpk2r38dlDxuyzt2SNRl2P0Fek3EkRKW9qNttboIoVPUIO592OSfc1Q0ey/snSVZsfab9Q7EdUh/hUH/AGupx7CpiMCpxtb2lTlWyPUyjC8sPbS3e3of/9k=",
    "waves": "data:image/jpeg;base64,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"
  };

  window.createHardwareUI = function createHardwareUI(actions) {
    let devMode = false;
    let hudHidden = true;
    let toastTimer = null;
    let toastReturnFocusEl = null;

    // -------------------------------------------------------------------------
    // 1. Gesture instrument (audio is unlocked only by clicking Sound / M)
    // -------------------------------------------------------------------------
    const sound = window.createGestureSound({ onError: showToast, onChange: syncAudioControls });

    function syncAudioControls() {
      const button = document.getElementById("btn-audio");
      const label = document.getElementById("audio-label");
      if (button) button.setAttribute("aria-pressed", String(sound.enabled));
      if (label) label.textContent = !sound.enabled ? "Sound Off"
        : sound.paused || sound.hidden ? "Sound Paused" : "Sound On";
    }

    // -------------------------------------------------------------------------
    // 2. 3-Button Hardware Bridge (Keyboard / DOM / Arduino Web Serial)
    // -------------------------------------------------------------------------
    const hardware = {
      _downAt: {},
      _sources: { 1: new Set(), 2: new Set(), 3: new Set() },

      pressDown(btnNum, source = "manual") {
        const sources = this._sources[btnNum];
        if (!sources || sources.has(source)) return;
        const wasDown = sources.size > 0;
        sources.add(source);
        if (wasDown) return;
        this._downAt[btnNum] = performance.now();
        setButtonPressed(btnNum, true);
        if (btnNum === 1) actions.onCycleTool();
        else if (btnNum === 2) actions.onCyclePalette();
        else actions.onSetPaused(true);
      },

      pressUp(btnNum, source = "manual") {
        const sources = this._sources[btnNum];
        if (!sources || !sources.delete(source) || sources.size > 0) return;
        delete this._downAt[btnNum];
        setButtonPressed(btnNum, false);
        if (btnNum === 3) actions.onSetPaused(false);
      },

      releaseAll(source) {
        [1, 2, 3].forEach((n) => {
          const sources = source ? [source] : [...this._sources[n]];
          sources.forEach((s) => this.pressUp(n, s));
        });
      },

      receiveSerialLine(line) {
        const text = line.trim();
        const event = /^B:([123]):(DOWN|UP)$/.exec(text);
        if (event) {
          const n = Number(event[1]);
          if (event[2] === "DOWN") this.pressDown(n, "serial");
          else this.pressUp(n, "serial");
          return true;
        }
        // Firmware lists pins in logical button order. Keep the previous
        // wiring format working until the updated sketch is uploaded.
        const status = /^STATUS D3=([01]) D2=([01]) D4=([01])$/.exec(text)
          || /^STATUS D2=([01]) D3=([01]) D4=([01])$/.exec(text);
        if (!status) return false; // Ignore firmware banners and malformed lines.
        // Reconcile all three inputs if an edge packet was missed. Source
        // tracking prevents repeated status lines from repeating an action.
        [1, 2, 3].forEach((n) => {
          if (status[n] === "0") this.pressDown(n, "serial");
          else this.pressUp(n, "serial");
        });
        return true;
      },

      logFeedbackPacket(comp, state, hapticCode = "NONE") {
        const [r, g, b] = state.palette.accentRgb;
        const f = comp.flowCurrents.length;
        const v = comp.crystalNuclei.length;
        const w = comp.waveEmitters.length;
        console.info("[Arduino TX Preview]", {
          led: `C:${r},${g},${b}`,
          oled1: `T1:${TOOL_LABELS[state.activeTool]} ${f}F ${v}V ${w}W`,
          oled2: `T2:${state.palette.shortName} D${Math.round(state.currentDepth * 100)} S${Math.round(state.currentSpeed * 100)}`,
          haptic: `H:${hapticCode}`,
        });
      },
    };

    // -------------------------------------------------------------------------
    // 3. DOM HUD Helpers & Accessible Popover Toast
    // -------------------------------------------------------------------------
    function setButtonPressed(btnNum, isDown) {
      const el = document.getElementById(`hw-btn-${btnNum}`);
      if (el) el.classList.toggle("is-pressed", isDown);
    }

    function pulseNeoPixel() {
      const np = document.getElementById("neopixel-preview");
      if (!np) return;
      np.classList.add("pulse");
      setTimeout(() => np.classList.remove("pulse"), 180);
    }

    function setRecordingState(isRecording, remainingSec) {
      const btn = document.getElementById("btn-export");
      const lbl = document.getElementById("export-label");
      if (btn) btn.dataset.recording = String(isRecording);
      if (lbl) lbl.textContent = isRecording ? `Rec ${remainingSec}s` : "Export 4K / 2× Clip";
    }

    function setTrackingStatus(statusState, text) {
      const pill = document.getElementById("tracking-status");
      const lbl = document.getElementById("tracking-label");
      if (pill) pill.dataset.state = statusState;
      if (lbl) lbl.textContent = text;
    }

    function syncDepthMeter(depth) {
      const pct = Math.round(depth * 100);
      document.documentElement.style.setProperty("--depth-pct", `${pct}%`);
      const valEl = document.getElementById("depth-val");
      if (valEl) valEl.textContent = `${pct}%`;
    }

    function syncStatusText(comp, state, tracker) {
      const pal = state.palette;
      const f = comp.flowCurrents.length;
      const v = comp.crystalNuclei.length;
      const w = comp.waveEmitters.length;
      const total = f + v + w;
      const toolLabel = TOOL_LABELS[state.activeTool];
      const depthPct = Math.round(state.currentDepth * 100);
      const spdPct = Math.round(state.currentSpeed * 100);

      const selLbl = document.getElementById("selection-label");
      if (selLbl) {
        selLbl.textContent = total === 0 ? `${toolLabel} · Empty` : `${toolLabel} · ${f}F ${v}V ${w}W`;
      }

      const oled1 = document.getElementById("oled-line-1");
      const oled2 = document.getElementById("oled-line-2");
      if (oled1) oled1.textContent = `${state.isPaused ? "PAUSED" : "TOOL: " + toolLabel} · ${f}F ${v}V ${w}W`;
      if (oled2) oled2.textContent = `${pal.shortName} · D${depthPct}% · SPD ${spdPct}%`;

      if (state.isPaused) {
        setTrackingStatus("paused", "Motion paused · gestures edit · release 3 to animate");
      } else if (state.isSculpting) {
        setTrackingStatus(
          "sculpting",
          `${tracker.hand.isPinched ? "Pinched" : "Mouse"} · ${toolLabel} (D${depthPct}% · S${spdPct}%)`
        );
      } else if (tracker.isReady()) {
        setTrackingStatus("ready", `Ready · Pinch left hand (${toolLabel})`);
      } else if (document.getElementById("tracking-status")?.dataset.state === "paused") {
        setTrackingStatus("fallback", `Ready · Drag + scroll (${toolLabel})`);
      }
    }

    function syncAll(comp, state, aspectLabel, tracker) {
      const pal = state.palette;
      const [r, g, b] = pal.accentRgb;

      document.documentElement.style.setProperty("--accent", `rgb(${r}, ${g}, ${b})`);
      document.documentElement.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);

      const palPill = document.getElementById("palette-pill-label");
      const aspectLbl = document.getElementById("aspect-label");
      const camBtn = document.getElementById("btn-cam");
      const modeBtn = document.getElementById("btn-mode");
      const modeLbl = document.getElementById("mode-label");

      if (palPill) palPill.textContent = `${TOOL_LABELS[state.activeTool]}: ${pal.name}`;
      if (aspectLbl) aspectLbl.textContent = aspectLabel;
      syncAudioControls();
      if (camBtn) camBtn.setAttribute("aria-pressed", String(tracker.isCamPipShown()));
      if (modeBtn) modeBtn.setAttribute("aria-pressed", String(devMode));
      if (modeLbl) modeLbl.textContent = devMode ? "Dev Mode" : "User Mode";

      const counts = {
        flow: comp.flowCurrents.length,
        voronoi: comp.crystalNuclei.length,
        waves: comp.waveEmitters.length,
      };

      const modeName = document.getElementById("hw-mode-label");
      const modeBadge = document.getElementById("badge-mode");
      const paletteBadge = document.getElementById("badge-palette");
      const pauseBadge = document.getElementById("badge-pause");
      if (modeName) modeName.textContent = `Mode: ${TOOL_LABELS[state.activeTool]}`;
      if (modeBadge) modeBadge.textContent = String(counts[state.activeTool]);
      if (paletteBadge) paletteBadge.textContent = pal.shortName;
      if (pauseBadge) pauseBadge.textContent = state.isPaused ? "PAUSED" : "LIVE";
      const pauseBtn = document.getElementById("hw-btn-3");
      if (pauseBtn) {
        pauseBtn.dataset.focused = String(state.isPaused);
        pauseBtn.setAttribute("aria-pressed", String(state.isPaused));
      }

      syncDepthMeter(state.currentDepth);
      syncStatusText(comp, state, tracker);
    }

    function toggleDevMode() {
      devMode = !devMode;
      document.body.classList.toggle("user-mode", !devMode);
      const dock = document.getElementById("controller-dock");
      if (dock) dock.inert = !devMode;
      sound.tick(devMode ? 523.25 : 392.0, 0.035);
      return devMode;
    }

    function toggleHud() {
      hudHidden = document.body.classList.toggle("hud-hidden");
      const restoreBtn = document.getElementById("hud-restore");
      if (restoreBtn) restoreBtn.hidden = !hudHidden;
      return hudHidden;
    }

    function syncTutorial(tutorial) {
      const overlay = document.getElementById("tutorial-overlay");
      const gripPanel = document.getElementById("tutorial-grip-panel");
      const pinchPanel = document.getElementById("tutorial-pinch-panel");
      const buttonsBar = document.getElementById("tutorial-buttons-bar");
      const gripVideo = document.getElementById("tutorial-grip-video");
      const statusEl = document.getElementById("grip-confirm-status");
      const stage = tutorial?.stage || "synth";
      const confirmed = tutorial?.confirmed;
      const count = confirmed ? confirmed.size : 0;

      if (overlay) {
        overlay.dataset.stage = stage;
        overlay.hidden = stage === "synth";
      }
      if (gripPanel) gripPanel.hidden = stage !== "grip";
      if (pinchPanel) pinchPanel.hidden = stage !== "pinch";
      if (buttonsBar) buttonsBar.hidden = stage !== "buttons";

      [1, 2, 3].forEach((n) => {
        const el = document.getElementById(`grip-check-${n}`);
        if (!el) return;
        const done = Boolean(confirmed && confirmed.has(n));
        el.dataset.confirmed = String(done);
        el.setAttribute("aria-pressed", String(done));
        const dot = typeof el.querySelector === "function" ? el.querySelector(".grip-check-dot") : null;
        if (dot) dot.textContent = done ? "✓" : String(n);
      });

      if (statusEl) {
        statusEl.textContent = count >= 3
          ? "All 3 buttons confirmed!"
          : `Press all 3 buttons to confirm (${count} / 3)`;
      }

      const pinchConfirmed = Boolean(tutorial?.pinchConfirmed);
      const isPinching = Boolean(tutorial?.isPinching);
      const handDetected = Boolean(tutorial?.handDetected);
      const pinchReady = Boolean(tutorial?.pinchReady);
      const cameraFailed = Boolean(tutorial?.cameraFailed);
      const pinchProgress = Math.max(0, Math.min(1, Number(tutorial?.pinchProgress) || 0));

      const pinchVisualFrame = document.getElementById("pinch-visual-frame");
      const pinchConfirmBox = document.getElementById("pinch-confirm-box");
      const pinchStatusEl = document.getElementById("pinch-confirm-status");
      const pinchPillEl = document.getElementById("pinch-check-pill");
      const pinchFillEl = document.getElementById("pinch-progress-fill");
      const pinchNextBtn = document.getElementById("btn-pinch-next");

      if (pinchVisualFrame) {
        pinchVisualFrame.dataset.pinching = String(isPinching);
        pinchVisualFrame.dataset.confirmed = String(pinchConfirmed);
      }
      if (pinchConfirmBox) {
        pinchConfirmBox.dataset.pinching = String(isPinching);
        pinchConfirmBox.dataset.confirmed = String(pinchConfirmed);
      }
      if (pinchFillEl) {
        pinchFillEl.style.width = `${Math.round((pinchConfirmed ? 1 : pinchProgress) * 100)}%`;
      }
      if (pinchPillEl) {
        pinchPillEl.textContent = pinchConfirmed
          ? "Confirmed ✓"
          : isPinching
            ? "Pinching…"
            : cameraFailed
              ? "No Camera"
              : "Waiting";
      }
      if (pinchStatusEl) {
        if (pinchConfirmed) {
          pinchStatusEl.textContent = "Left-hand pinch registered!";
        } else if (cameraFailed) {
          pinchStatusEl.textContent = "Camera unavailable — click Button Guide to continue";
        } else if (!pinchReady) {
          pinchStatusEl.textContent = "Starting camera & hand tracker…";
        } else if (isPinching) {
          const heldSec = (pinchProgress * 2).toFixed(1);
          pinchStatusEl.textContent = `Pinch detected — hold steady (${heldSec} / 2.0s)`;
        } else if (handDetected) {
          pinchStatusEl.textContent = "Hand detected — pinch thumb & index together";
        } else {
          pinchStatusEl.textContent = "Hold your left hand up in front of the camera";
        }
      }
      if (pinchNextBtn) {
        pinchNextBtn.disabled = !(pinchConfirmed || cameraFailed);
      }

      if (gripVideo) {
        if (stage === "grip") {
          gripVideo.loop = true;
          gripVideo.muted = true;
          gripVideo.play?.()?.catch?.(() => {});
        } else {
          gripVideo.loop = false;
          gripVideo.pause?.();
        }
      }
    }

    function syncPostExport(postExport) {
      const overlay = document.getElementById("post-export-overlay");
      const descEl = document.getElementById("post-export-desc");
      const open = Boolean(postExport?.open);
      if (overlay) overlay.hidden = !open;
      if (descEl && postExport?.summary) {
        descEl.textContent = `${postExport.summary} — choose what to do next:`;
      }
    }

    function hideToast(toast) {
      if (!toast) return;
      if (typeof toast.hidePopover === "function") {
        try { toast.hidePopover(); } catch (_) { toast.classList.remove(":popover-open"); }
      } else {
        toast.classList.remove(":popover-open");
      }
    }

    function scheduleToastDismiss(toast, delayMs) {
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (!toast) return;
        if (typeof toast.contains === "function" && toast.contains(document.activeElement)) return;
        hideToast(toast);
      }, delayMs);
    }

    function showToast(payload) {
      const toast = document.getElementById("export-toast");
      const msgEl = document.getElementById("toast-message");
      const swatchEl = document.getElementById("toast-swatch");
      const modeImgEl = document.getElementById("toast-mode-img");
      const liveEl = document.getElementById("live-announcer");

      const isObj = payload && typeof payload === "object";
      const kind = isObj && (payload.type === "color" || payload.type === "mode")
        ? payload.type
        : "text";
      const announcement = isObj ? String(payload.announcement || "") : String(payload || "");

      if (toast) toast.dataset.kind = kind;

      if (kind === "color") {
        const pal = payload.palette || {};
        const fallbackColor = Array.isArray(pal.accentRgb)
          ? `rgb(${pal.accentRgb[0]}, ${pal.accentRgb[1]}, ${pal.accentRgb[2]})`
          : "rgb(var(--accent-rgb))";
        const stops = Array.isArray(pal.colors) && pal.colors.length > 0
          ? pal.colors
          : [fallbackColor];

        if (swatchEl) {
          swatchEl.hidden = false;
          swatchEl.setAttribute("aria-label", announcement || pal.name || "Selected color palette");
          if (swatchEl.style && typeof swatchEl.style.setProperty === "function") {
            for (let i = 0; i < 5; i++) {
              const color = stops[Math.min(i, stops.length - 1)] || fallbackColor;
              swatchEl.style.setProperty(`--swatch-${i}`, color);
            }
          }
        }
        if (modeImgEl) modeImgEl.hidden = true;
        if (msgEl) {
          msgEl.hidden = true;
          msgEl.textContent = "";
        }
      } else if (kind === "mode") {
        const tool = payload.tool;
        const src = TOOL_PREVIEW_IMAGES[tool] || TOOL_PREVIEW_FALLBACKS[tool] || "";
        if (modeImgEl) {
          modeImgEl.hidden = !src;
          if (src) {
            modeImgEl.dataset.tool = tool;
            modeImgEl.src = src;
            modeImgEl.alt = announcement || `${TOOL_LABELS[tool] || tool} mode`;
          }
        }
        if (swatchEl) swatchEl.hidden = true;
        if (msgEl) {
          msgEl.hidden = true;
          msgEl.textContent = "";
        }
      } else {
        if (swatchEl) swatchEl.hidden = true;
        if (modeImgEl) modeImgEl.hidden = true;
        if (msgEl) {
          msgEl.hidden = false;
          msgEl.textContent = announcement;
        }
      }

      if (announcement) {
        if (typeof document.ariaNotify === "function") {
          document.ariaNotify(announcement);
        } else if (liveEl) {
          liveEl.textContent = announcement;
        }
      }

      if (toast && typeof toast.showPopover === "function") {
        try { toast.showPopover(); } catch (_) { toast.classList.add(":popover-open"); }
      } else if (toast) {
        toast.classList.add(":popover-open");
      }

      scheduleToastDismiss(toast, kind === "text" ? 3600 : 2400);
    }

    function bindEvents() {
      [1, 2, 3].forEach((n) => {
        const btn = document.getElementById(`hw-btn-${n}`);
        if (!btn) return;
        btn.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          btn.setPointerCapture(e.pointerId);
          hardware.pressDown(n, "pointer");
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach((eventName) => {
          btn.addEventListener(eventName, () => hardware.pressUp(n, "pointer"));
        });
        btn.addEventListener("keydown", (e) => {
          if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
            e.preventDefault();
            hardware.pressDown(n, "dom-keyboard");
          }
        });
        btn.addEventListener("keyup", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            hardware.pressUp(n, "dom-keyboard");
          }
        });
      });

      document.getElementById("btn-undo")?.addEventListener("click", actions.onUndo);
      document.getElementById("btn-clear")?.addEventListener("click", actions.onClear);
      document.getElementById("btn-palette")?.addEventListener("click", actions.onCyclePalette);
      document.getElementById("btn-export")?.addEventListener("click", actions.onExport);
      document.getElementById("btn-aspect")?.addEventListener("click", actions.onToggleAspect);
      document.getElementById("btn-controller")?.addEventListener("click", actions.onToggleController);
      document.getElementById("btn-audio")?.addEventListener("click", actions.onToggleSound);
      document.getElementById("btn-cam")?.addEventListener("click", actions.onToggleCam);
      document.getElementById("btn-mode")?.addEventListener("click", actions.onToggleDevMode);
      document.getElementById("btn-hud")?.addEventListener("click", toggleHud);
      document.getElementById("hud-restore")?.addEventListener("click", toggleHud);

      [1, 2, 3].forEach((n) => {
        document.getElementById(`grip-check-${n}`)?.addEventListener("click", () => {
          actions.onConfirmGripButton?.(n);
        });
      });
      document.getElementById("btn-tutorial-skip")?.addEventListener("click", () => {
        actions.onTutorialNext?.();
      });
      document.getElementById("btn-pinch-back")?.addEventListener("click", () => {
        actions.onTutorialBackFromPinch?.();
      });
      document.getElementById("btn-pinch-next")?.addEventListener("click", () => {
        actions.onTutorialNextFromPinch?.();
      });
      document.getElementById("btn-tutorial-back")?.addEventListener("click", () => {
        actions.onTutorialBack?.();
      });
      document.getElementById("btn-tutorial-open")?.addEventListener("click", () => {
        actions.onTutorialOpenSynth?.();
      });
      document.getElementById("btn-post-export-exit")?.addEventListener("click", () => {
        actions.onPostExportExit?.();
      });
      document.getElementById("btn-post-export-reset")?.addEventListener("click", () => {
        actions.onPostExportReset?.();
      });

      // Preload mode preview thumbnails (retaining references) and attach inline fallbacks
      // so mode toasts never render a broken image if the local server stops or assets are missing.
      const preloadedModeImages = [];
      if (typeof Image === "function") {
        Object.values(TOOL_PREVIEW_IMAGES).forEach((src) => {
          const img = new Image();
          img.src = src;
          preloadedModeImages.push(img);
        });
      }

      const modeImgEl = document.getElementById("toast-mode-img");
      if (modeImgEl) {
        modeImgEl.addEventListener("error", () => {
          const tool = modeImgEl.dataset.tool;
          const fallback = TOOL_PREVIEW_FALLBACKS[tool];
          if (fallback && modeImgEl.src !== fallback) {
            modeImgEl.src = fallback;
          }
        });
      }

      const toast = document.getElementById("export-toast");
      if (toast) {
        toast.addEventListener("focusin", (e) => {
          if (e.relatedTarget && !toast.contains(e.relatedTarget)) {
            toastReturnFocusEl = e.relatedTarget;
          }
        });
        toast.addEventListener("focusout", (e) => {
          if (!toast.contains(e.relatedTarget)) {
            toastReturnFocusEl = null;
            scheduleToastDismiss(toast, 1200);
          }
        });
        toast.addEventListener("toggle", (e) => {
          if (e.newState === "closed") {
            clearTimeout(toastTimer);
            if (toastReturnFocusEl && typeof toastReturnFocusEl.focus === "function" && toastReturnFocusEl.isConnected) {
              toastReturnFocusEl.focus();
            }
            toastReturnFocusEl = null;
          }
        });
      }

      const releaseLocalInputs = () => {
        ["keyboard", "dom-keyboard", "pointer"].forEach((source) => hardware.releaseAll(source));
      };
      window.addEventListener("blur", releaseLocalInputs);
      document.addEventListener("visibilitychange", () => {
        sound.setHidden(document.hidden);
        if (document.hidden) releaseLocalInputs();
      });
    }

    return {
      TOOL_LABELS,
      TOOL_PREVIEW_IMAGES,
      hardware,
      sound,
      bindEvents,
      syncAll,
      syncDepthMeter,
      syncStatusText,
      setRecordingState,
      setTrackingStatus,
      setSerialState(state) {
        const button = document.getElementById("btn-controller");
        const label = document.getElementById("controller-label");
        const status = document.getElementById("controller-status");
        const statusLabel = document.getElementById("controller-status-label");
        const connected = ["connected", "receiving", "silent"].includes(state);
        if (button) {
          button.disabled = state === "connecting";
          button.setAttribute("aria-pressed", String(connected));
        }
        if (label) label.textContent = state === "connecting" ? "Connecting…"
          : connected ? "Disconnect controller" : "Connect controller";
        if (status) status.dataset.state = state;
        if (statusLabel) statusLabel.textContent = {
          disconnected: "USB: disconnected", connecting: "USB: connecting…",
          connected: "USB: waiting for Uno…", receiving: "USB: receiving",
          silent: "USB: no button data — check sketch / 9600 baud",
        }[state];
      },
      setControllerData(line) {
        const lastLine = document.getElementById("controller-last-line");
        if (lastLine) lastLine.textContent = `Last USB message: ${line.slice(0, 100)}`;
      },
      pulseNeoPixel,
      syncTutorial,
      syncPostExport,
      toggleDevMode,
      toggleHud,
      isHudHidden: () => hudHidden,
      showToast,
    };
  };
})();
