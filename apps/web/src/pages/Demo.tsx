import { useEffect } from "react";
import { WidgetHost, demoAttrs } from "../widget";

/** Full-screen widget, for sharing and for checking it on a phone. */
export function Demo() {
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => void (document.body.style.overflow = "");
  }, []);
  return (
    <div className="demo-main" style={{ height: "calc(100dvh - 66px)", padding: "0 16px 16px" }}>
      <WidgetHost attrs={demoAttrs()} className="demo-host" />
    </div>
  );
}
