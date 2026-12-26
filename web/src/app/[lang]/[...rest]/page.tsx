import { notFound } from "next/navigation";

/** Any address that isn't a page, so the "not found" message keeps the menu and the chosen language. */
export const generateStaticParams = () => [];
export default function Page() { notFound(); }
