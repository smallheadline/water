import { Listing, metadataFor, type Props } from "../../../location/listing";
export const dynamic = "force-dynamic";
export function generateMetadata(props: Props) {
  return metadataFor(props, true);
}
export default function Page({ params }: Props) {
  return <Listing params={params} es={true} />;
}
