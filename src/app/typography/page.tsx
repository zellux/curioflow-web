import { notFound } from "next/navigation";
import { Playground } from "./playground";

export const metadata = { title: "Typography Playground · Curioflow" };

export default function TypographyPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <Playground />;
}
