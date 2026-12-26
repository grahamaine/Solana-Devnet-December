"use client";
import { CopyNumber } from "./CopyNumber";
import { cls } from "./ui";

/** Opens WhatsApp with the message written, ready to choose who gets it. */
export const WhatsAppButton = ({ message, children = "Share on WhatsApp", className = cls.primary }: { message: string; children?: string; className?: string }) => (
  <a className={className} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">{children}</a>
);

/** A link to pass on. The message goes above the link. */
export function ShareLink({ url, message }: { url: string; message: string }) {
  return (
    <>
      <WhatsAppButton message={`${message}\n${url}`} />
      <CopyNumber value={url} oneLine />
    </>
  );
}
