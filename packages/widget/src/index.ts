import { StallaMap } from "./element";

export { StallaMap };
export { RemoteHoldService, formatEventDate } from "./remote";
export type { RemoteOptions } from "./remote";
export type { StallaEventInfo } from "./element";

if (!customElements.get("stalla-map")) customElements.define("stalla-map", StallaMap);
