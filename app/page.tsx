import { readRoute } from "@/lib/navigation";
import Sottolalbero from "./sottolalbero";

export default async function Home({ searchParams }: PageProps<"/">) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") query.set(key, value);
  }
  return <Sottolalbero initialRoute={readRoute(query)} />;
}
