"use client";
import NextLink from "next/link";
import type { ComponentProps } from "react";
import { useLight } from "@/state/light";

/** A link that only loads its page early when data is cheap. */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink {...props} prefetch={useLight() ? false : props.prefetch} />;
}
