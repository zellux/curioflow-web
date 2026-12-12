import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export default async function RootPage() {
  const cookieStore = await cookies();
  const startPage = cookieStore.get("curioflow-start-page")?.value;
  redirect((startPage === "today" ? "/today" : "/home") as Route);
}
