import { nextCollectible } from "./analytics";

/** What the child's stars bring next, in words. */
export function nextItemText(stars: number): string {
  const next = nextCollectible(stars);
  return next ? `อีก ${next.stars - stars} ดาว ได้${next.name}` : "สะสมของครบทุกชิ้นแล้ว";
}
