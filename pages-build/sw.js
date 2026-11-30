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
    "revision": "529056f678afc76585850a40607fe998"
  }, {
    "url": "pwa-512x512.png",
    "revision": "50cda8b09101f768fdf6551cf2151af1"
  }, {
    "url": "pwa-192x192.png",
    "revision": "aefc690a6fbb24aeaed4c2a21bdafbb8"
  }, {
    "url": "index.html",
    "revision": "409f534bd11a1dffc95f90603c42526d"
  }, {
    "url": "icon.svg",
    "revision": "77f45983ab72c426ed8f588052debcb5"
  }, {
    "url": "favicon.ico",
    "revision": "f6f6968a34361986b81c7262bb4b4c84"
  }, {
    "url": "favicon-48x48.png",
    "revision": "90c6de8eedf5cb203dd7b7948b11f0d7"
  }, {
    "url": "favicon-32x32.png",
    "revision": "895323b0b846dfbbfb7148128b222b18"
  }, {
    "url": "favicon-16x16.png",
    "revision": "98d5faa4d85332367b4723f76875c9df"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "befdc27029ae31e28fc38c512c5c37ae"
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
    "revision": "befdc27029ae31e28fc38c512c5c37ae"
  }, {
    "url": "favicon-16x16.png",
    "revision": "98d5faa4d85332367b4723f76875c9df"
  }, {
    "url": "favicon-32x32.png",
    "revision": "895323b0b846dfbbfb7148128b222b18"
  }, {
    "url": "favicon-48x48.png",
    "revision": "90c6de8eedf5cb203dd7b7948b11f0d7"
  }, {
    "url": "favicon.ico",
    "revision": "f6f6968a34361986b81c7262bb4b4c84"
  }, {
    "url": "icon.svg",
    "revision": "77f45983ab72c426ed8f588052debcb5"
  }, {
    "url": "pwa-192x192.png",
    "revision": "aefc690a6fbb24aeaed4c2a21bdafbb8"
  }, {
    "url": "pwa-512x512.png",
    "revision": "50cda8b09101f768fdf6551cf2151af1"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "529056f678afc76585850a40607fe998"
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
