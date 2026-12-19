import { Redirect } from "expo-router";

/** Shubix's articles are the Guides, as on the website (/blog goes to /guides). */
export default function BlogScreen() {
  return <Redirect href={"/guides" as never} />;
}
