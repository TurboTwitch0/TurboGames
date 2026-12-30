/* Construct needs a real asset folder for its workers. Some builds already
   use complete URLs and just need recovery for interrupted downloads. */
(() => {
  const {project: mainProject, pathfinding, workersOnly, frameCallbacks, mainThread} = document.currentScript.dataset;
  // The Basket Random and Boxing Random exports use cancelAnimationFrame for
  // both scheduling (callback) and cancellation (numeric handle). Without a
  // new frame their intro is visible but the Play button never responds.
  if (frameCallbacks) {
    const cancel = window.cancelAnimationFrame.bind(window);
    window.cancelAnimationFrame = handle => typeof handle === "function"
      ? window.requestAnimationFrame(handle)
      : cancel(handle);
  }

  Object.defineProperty(window, "RuntimeInterface", {
    configurable: true,
    set(Runtime) {
      class PlayerRuntime extends Runtime {
        constructor(options) {
          if (workersOnly) {
            super(options);
            return;
          }
          const root = new URL(".", document.baseURI).href;
          // Construct changed the name of this option between engine releases.
          // The worker code appends scriptFolder, which must be relative.
          const settings = { baseUrl: root, runtimeBaseUrl: root, ...options };
          // These exports fail in the sandbox's blob module worker before the
          // first engine import. Construct can run its main runtime on the page
          // while still using the separate dispatch and job workers.
          if (mainThread === "1") settings.useWorker = false;
          if (settings.scriptFolder?.startsWith("https://")) settings.scriptFolder = "scripts/";
          if (mainProject && settings.projectScripts) {
            settings.projectScripts = settings.projectScripts.map(entry =>
              entry[0] === settings.mainProjectScript ? [entry[0], mainProject] : entry);
          }
          super(settings);
        }

        _OnBeforeCreateRuntime(...args) {
          // Pathfinding jobs can load extra scripts after the main worker.
          const runtime = window.C3?.Runtime?.prototype;
          const addScripts = runtime?.AddJobWorkerScripts;
          if (pathfinding && addScripts) {
            runtime.AddJobWorkerScripts = function (urls) {
              return addScripts.call(this, urls.map(url => new URL(url, document.baseURI).href));
            };
          }
          return super._OnBeforeCreateRuntime(...args);
        }

        CreateWorker(url, baseOrOptions, ...rest) {
          // Newer versions resolve relative worker scripts against location.href
          // directly. Older versions pass an explicit base as the second argument.
          if (!workersOnly && typeof baseOrOptions !== "string") {
            // One export concatenates "scripts/" and an absolute worker URL.
            const duplicate = "scripts/" + document.baseURI;
            if (url.startsWith(duplicate)) url = "scripts/" + url.slice(duplicate.length);
            url = new URL(url, document.baseURI).href;
          }
          const launch = () => super.CreateWorker(url, baseOrOptions, ...rest);
          const pending = launch();
          // Construct fetches these cross-origin scripts before making the
          // Worker. A network rejection here otherwise leaves no canvas.
          if (!/(?:^|\/)(?:dispatch|job)worker\.js(?:[?#]|$)/.test(url) || !pending?.catch) return pending;
          return pending.catch(async error => {
            if (error?.name !== "TypeError" || !/failed to fetch|networkerror|load failed/i.test(error.message)) {
              throw error;
            }
            await new Promise(resolve => setTimeout(resolve, 480));
            return launch();
          });
        }
      }
      Object.defineProperty(window, "RuntimeInterface", {
        configurable: true, writable: true, value: PlayerRuntime
      });
    }
  });
})();
