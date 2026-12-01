import { StallaMap } from "./element";

export { StallaMap };
export type { StallaEventInfo } from "./element";

if (!customElements.get("stalla-map")) customElements.define("stalla-map", StallaMap);
