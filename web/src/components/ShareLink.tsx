"use client";
import { useText } from "@/i18n/client";
import { CopyNumber } from "./CopyNumber";
import { cls } from "./ui";

/** Opens WhatsApp with the message written, ready to choose who gets it. */
export const WhatsAppButton = ({ message, children, className = cls.primary }: { message: string; children?: string; className?: string }) => {
  const { t } = useText();
  return <a className={className} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">{children ?? t("Share on WhatsApp")}</a>;
};

/** A link to pass on. The message goes above the link. */
export function ShareLink({ url, message }: { url: string; message: string }) {
  return (
    <>
      <WhatsAppButton message={`${message}\n${url}`} />
      <CopyNumber value={url} oneLine />
    </>
  );
}
