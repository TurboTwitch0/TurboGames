/* Only for the Construct exports that infer their asset folder from location.
   An isolated player has about:srcdoc as its address. Its base element points
   to the real game folder, including the workers that initialize the canvas. */
(() => {
  const {project: mainProject, pathfinding} = document.currentScript.dataset;
  Object.defineProperty(window, "RuntimeInterface", {
    configurable: true,
    set(Runtime) {
      class PlayerRuntime extends Runtime {
        constructor(options) {
          const root = new URL(".", document.baseURI).href;
          // Construct changed the name of this option between engine releases.
          // The worker code appends scriptFolder, which must be relative.
          const settings = { baseUrl: root, runtimeBaseUrl: root, ...options };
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
          if (typeof baseOrOptions !== "string") {
            // One export concatenates "scripts/" and an absolute worker URL.
            const duplicate = "scripts/" + document.baseURI;
            if (url.startsWith(duplicate)) url = "scripts/" + url.slice(duplicate.length);
            url = new URL(url, document.baseURI).href;
          }
          return super.CreateWorker(url, baseOrOptions, ...rest);
        }
      }
      Object.defineProperty(window, "RuntimeInterface", {
        configurable: true, writable: true, value: PlayerRuntime
      });
    }
  });
})();
