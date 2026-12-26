"use client";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { deviceStore } from "@/lib/client";
import { Card, cls } from "./ui";

type InstallEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window { installEvent?: InstallEvent | null }
}

// The browser may offer the install before React is running, so a tiny inline script keeps the offer.
const CHANGED = "install-changed";
const KEEP_OFFER = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.installEvent=e;dispatchEvent(new Event("${CHANGED}"))})`;
export const InstallListener = () => <script dangerouslySetInnerHTML={{ __html: KEEP_OFFER }} />;

const setOffer = (e: InstallEvent | null) => { window.installEvent = e; window.dispatchEvent(new Event(CHANGED)); };
const subscribe = (fn: () => void) => { window.addEventListener(CHANGED, fn); return () => window.removeEventListener(CHANGED, fn); };
const useOffer = () => useSyncExternalStore(subscribe, () => window.installEvent ?? null, () => null);

type Device = "iphone" | "android" | "mac-safari" | "firefox" | "computer";
function detect(): Device {
  const ua = navigator.userAgent;
  // iPads say they are Macs, but Macs have no touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iphone";
  if (/Android/.test(ua)) return "android";
  if (/Firefox/.test(ua)) return "firefox";
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return "mac-safari";
  return "computer";
}

const B = ({ children }: { children: ReactNode }) => <strong className="text-white">{children}</strong>;
const STEPS: Record<Device, ReactNode[]> = {
  iphone: [
    <>Tap the <B>Share</B> button. If you don&apos;t see it, tap <B>•••</B> first.</>,
    <>Scroll down and tap <B>Add to Home Screen</B>.</>,
    <>Tap <B>Add</B>. Then open SolanaSpender from your Home Screen.</>,
  ],
  android: [
    <>Open this page in <B>Chrome</B>, then tap <B>⋮</B> at the top.</>,
    <>Tap <B>Add to Home screen</B> or <B>Install app</B>.</>,
    <>Open SolanaSpender from your apps.</>,
  ],
  "mac-safari": [
    <>In the menu bar, click <B>File</B>, then <B>Add to Dock</B>.</>,
    <>Click <B>Add</B>. Then open SolanaSpender from your Dock.</>,
  ],
  firefox: [
    <>Open this page in <B>Chrome</B> or <B>Edge</B>.</>,
    <>Click <B>Install app</B> here.</>,
  ],
  computer: [
    <>Open this page in <B>Chrome</B> or <B>Edge</B>.</>,
    <>Click the install icon at the right of the address bar, or look for <B>Install</B> in the browser menu.</>,
  ],
};

const store = deviceStore<boolean>();
const HIDE = "install-hidden";

/** Offers to install the site as an app. Shows nothing once it runs as one. */
export function InstallApp({ canHide = false }: { canHide?: boolean }) {
  const offer = useOffer();
  const [device, setDevice] = useState<Device | null>(null); // null until we know this isn't the installed app
  const [showSteps, setShowSteps] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const isApp = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (!isApp && !(canHide && store.read(HIDE))) setDevice(detect());
    const done = () => { setInstalled(true); setOffer(null); };
    window.addEventListener("appinstalled", done);
    return () => window.removeEventListener("appinstalled", done);
  }, [canHide]);

  if (!device) return null;

  const install = async () => {
    if (!offer) return setShowSteps(true);
    try {
      await offer.prompt();
      await offer.userChoice;
    } catch (e) { console.warn(e); setShowSteps(true); }
    setOffer(null); // the browser lets each offer be used once
  };

  return (
    <Card
      title="Get the app"
      right={canHide && !installed && <button className={cls.link} onClick={() => { store.write(HIDE, true); setDevice(null); }}>Not now</button>}
    >
      {installed ? (
        <p className="text-sm text-[#aab7c0]">Installed. Open SolanaSpender from your {device === "android" ? "apps" : "desktop or apps"}.</p>
      ) : (
        <>
          <p className="text-sm text-[#aab7c0]">
            Put SolanaSpender on this {device === "iphone" || device === "android" ? "device" : "computer"} and open it like any other app. It&apos;s free and takes almost no space.
          </p>
          {showSteps ? (
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-[#d5dde2] marker:text-[#0af0f5]">
              {STEPS[device].map((s, i) => <li key={i}>{s}</li>)}
            </ol>
          ) : (
            <button className={cls.outline} onClick={install}>{offer ? "Install app" : "Show me how"}</button>
          )}
          {device === "iphone" && showSteps && <p className="text-xs text-[#94a3ad]">The app asks you to sign in once more. Use the same email to see the same balance.</p>}
        </>
      )}
    </Card>
  );
}

/** Registers the offline page (public/sw.js). It never stores balances or payments. */
export function OfflinePage() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((e) => console.warn(e));
  }, []);
  return null;
}
