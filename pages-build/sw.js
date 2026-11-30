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
define(['./workbox-5ccb27be'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "66074e9ce231209ceaa14f08fe9a6176"
  }, {
    "url": "pwa-512x512.png",
    "revision": "67abe7f84985a026df3d414b486906c9"
  }, {
    "url": "pwa-192x192.png",
    "revision": "9216ffe8a8e695d5e89d79dc788ce08b"
  }, {
    "url": "index.html",
    "revision": "a3466bfa4057819b4e6a244aa443947e"
  }, {
    "url": "icon.svg",
    "revision": "77f45983ab72c426ed8f588052debcb5"
  }, {
    "url": "favicon.ico",
    "revision": "ef0098ef666e56c1b6f31aece2965d35"
  }, {
    "url": "favicon-48x48.png",
    "revision": "4a06311b4ff7fdc1feca569a662911ad"
  }, {
    "url": "favicon-32x32.png",
    "revision": "2992673465601b428e6a8319dfbc5b44"
  }, {
    "url": "favicon-16x16.png",
    "revision": "e09d50363c8954d2ac9d914f41960f39"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "a17d9aeeb355870be274d4c83b1d24ce"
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
    "url": "assets/images/logo-totinav.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "a17d9aeeb355870be274d4c83b1d24ce"
  }, {
    "url": "favicon-16x16.png",
    "revision": "e09d50363c8954d2ac9d914f41960f39"
  }, {
    "url": "favicon-32x32.png",
    "revision": "2992673465601b428e6a8319dfbc5b44"
  }, {
    "url": "favicon-48x48.png",
    "revision": "4a06311b4ff7fdc1feca569a662911ad"
  }, {
    "url": "favicon.ico",
    "revision": "ef0098ef666e56c1b6f31aece2965d35"
  }, {
    "url": "icon.svg",
    "revision": "77f45983ab72c426ed8f588052debcb5"
  }, {
    "url": "pwa-192x192.png",
    "revision": "9216ffe8a8e695d5e89d79dc788ce08b"
  }, {
    "url": "pwa-512x512.png",
    "revision": "67abe7f84985a026df3d414b486906c9"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "66074e9ce231209ceaa14f08fe9a6176"
  }, {
    "url": "manifest.webmanifest",
    "revision": "d471a588d93447098ea0fda4a5917e6c"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("./index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.StaleWhileRevalidate({
    "cacheName": "totinav-google-fonts-css",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "totinav-google-fonts-files",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
