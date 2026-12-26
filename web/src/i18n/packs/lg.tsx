"use client";
import type { ReactNode } from "react";
import { TextContext } from "../client";
import { lg } from "../lg";
import { makeText } from "../text";

const text = makeText("lg", lg);
export default function Pack({ children }: { children: ReactNode }) {
  return <TextContext.Provider value={text}>{children}</TextContext.Provider>;
}
