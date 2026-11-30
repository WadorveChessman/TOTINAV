/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "f4d0564c9b5e7bc6946629265164358b"
  }, {
    "url": "pwa-512x512.png",
    "revision": "ded40c0840aeec414d14317b0de54e60"
  }, {
    "url": "pwa-192x192.png",
    "revision": "e7bc6d2efb1c6c4bcd17f5244897f3b7"
  }, {
    "url": "index.html",
    "revision": "6a5a424bad00d4b232531aa7cf20d114"
  }, {
    "url": "icon.svg",
    "revision": "77f45983ab72c426ed8f588052debcb5"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "ce19e57a37353a03509ce97863aff6cf"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/totinav_hero_harbor_1796057775335-CFCbVeqU.jpg",
    "revision": null
  }, {
    "url": "assets/totinav_captain_portrait_1796057775398-DBImCmXE.jpg",
    "revision": null
  }, {
    "url": "assets/totinav-app.js",
    "revision": null
  }, {
    "url": "assets/totinav-app.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "ce19e57a37353a03509ce97863aff6cf"
  }, {
    "url": "icon.svg",
    "revision": "77f45983ab72c426ed8f588052debcb5"
  }, {
    "url": "pwa-192x192.png",
    "revision": "e7bc6d2efb1c6c4bcd17f5244897f3b7"
  }, {
    "url": "pwa-512x512.png",
    "revision": "ded40c0840aeec414d14317b0de54e60"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "f4d0564c9b5e7bc6946629265164358b"
  }, {
    "url": "manifest.webmanifest",
    "revision": "7315bdb5b4a50a456be494fdc8e7e317"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));
