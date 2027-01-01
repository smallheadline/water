import { Listing, metadataFor, type Props } from "../listing";
export const dynamic = "force-dynamic";
export function generateMetadata(props: Props) {
  return metadataFor(props, false);
}
export default function Page({ params }: Props) {
  return <Listing params={params} es={false} />;
}
