"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

async function waitForVisibleImages(signal: AbortSignal) {
  const visibleImages = Array.from(document.images).filter((image) => {
    const bounds = image.getBoundingClientRect();
    return (
      bounds.bottom > 0 &&
      bounds.top < window.innerHeight &&
      bounds.right > 0 &&
      bounds.left < window.innerWidth
    );
  });

  await Promise.all(
    visibleImages.map((image) => {
      image.loading = "eager";
      if (image.complete) return Promise.resolve();

      return new Promise<void>((resolve) => {
        const finish = () => {
          image.removeEventListener("load", finish);
          image.removeEventListener("error", finish);
          resolve();
        };

        image.addEventListener("load", finish, { signal });
        image.addEventListener("error", finish, { signal });
      });
    }),
  );
}

export default function LandingPageLoader() {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";

    const finishLoading = async () => {
      await document.fonts.ready;
      await waitForVisibleImages(controller.signal);
      if (active) {
        root.style.overflow = previousOverflow;
        setLoaded(true);
      }
    };

    const onWindowLoad = () => {
      void finishLoading();
    };

    if (document.readyState === "complete") {
      void finishLoading();
    } else {
      window.addEventListener("load", onWindowLoad, { once: true });
    }

    return () => {
      active = false;
      controller.abort();
      root.style.overflow = previousOverflow;
      window.removeEventListener("load", onWindowLoad);
    };
  }, []);

  return (
    <div
      aria-label="Loading"
      aria-busy={!loaded}
      aria-hidden={loaded}
      className={`landing-page-loader${loaded ? " landing-page-loader-hidden" : ""}`}
      role="status"
    >
      <div aria-hidden="true" className="brand brand-light landing-loader-brand">
        <span className="landing-loader-emblem-wrap">
          <Image
            alt=""
            className="brand-emblem landing-loader-emblem-base"
            height={50}
            loading="eager"
            src="/images/surecrest-emblem.png"
            width={90}
          />
          <span className="landing-loader-trace landing-loader-trace-white" />
          <span className="landing-loader-trace landing-loader-trace-gold" />
        </span>
        <span className="brand-word">
          <span className="brand-name">
            <span className="landing-loader-sure">SURE</span>
            <span className="landing-loader-crest">CREST</span>
          </span>
          <span className="brand-caption">BANK</span>
        </span>
      </div>
    </div>
  );
}
