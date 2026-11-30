import Sottolalbero from "@/app/sottolalbero";
import { inviteRoute } from "@/lib/navigation";

export default async function InviteCallback({ params }: PageProps<"/accesso/invito/[code]">) {
  const { code } = await params;
  return <Sottolalbero initialRoute={inviteRoute(code)} />;
}
