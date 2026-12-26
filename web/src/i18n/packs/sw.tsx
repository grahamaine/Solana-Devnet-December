"use client";
import type { ReactNode } from "react";
import { TextContext } from "../client";
import { sw } from "../sw";
import { makeText } from "../text";

const text = makeText("sw", sw);
export default function Pack({ children }: { children: ReactNode }) {
  return <TextContext.Provider value={text}>{children}</TextContext.Provider>;
}
