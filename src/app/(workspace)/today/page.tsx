import { CurioflowHome, type HomeProps } from "@/app/curioflow-home";

export default function TodayPage({ searchParams }: HomeProps) {
  return CurioflowHome({ searchParams, routeParams: { view: "today" } });
}
