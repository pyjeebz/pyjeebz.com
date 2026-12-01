import { getCollection } from "astro:content";

// The writings on the site: everything while developing, only what's marked
// `status: published` in a build.
export const getWritings = () =>
  getCollection(
    "writings",
    ({ data }) => import.meta.env.DEV || data.status === "published",
  );
