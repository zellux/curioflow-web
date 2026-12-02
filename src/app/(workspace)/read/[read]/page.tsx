import { CurioflowHome, type HomeProps } from "@/app/curioflow-home";

type ReadPageProps = {
  params: Promise<{ read: string }>;
  searchParams?: HomeProps["searchParams"];
};

// Library filtered by read status, e.g. /read/unread. The reader page for an item is /item/<itemId>.
export default async function ReadPage({ params, searchParams }: ReadPageProps) {
  const { read } = await params;
  return CurioflowHome({ searchParams, routeParams: { read } });
}
