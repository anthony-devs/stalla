import type { ReactNode } from "react";
import { Code } from "../ui";

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const H2 = ({ children }: { children: string }) => <h2 id={slug(children)}>{children}</h2>;
export const H3 = ({ children }: { children: string }) => <h3>{children}</h3>;
export const P = ({ children }: { children: ReactNode }) => <p>{children}</p>;
export const C = ({ children }: { children: ReactNode }) => <code className="i">{children}</code>;
export const Note = ({ title, children }: { title?: string; children: ReactNode }) => (
  <div className="callout">{title && <b>{title} </b>}{children}</div>
);

export function Ep({ method, path, auth, summary, params, body, response, id }: { method: "GET" | "POST" | "DELETE" | "PATCH"; path: string; auth: string; summary: string; params?: [string, string][]; body?: string; response?: string; id: string }) {
  return (
    <div className="ep" id={id}>
      <div className="ep-head">
        <span className={`method m-${method.toLowerCase()}`}>{method}</span>
        <code>{path}</code>
        <span className="auth">{auth}</span>
      </div>
      <div className="ep-body">
        <p>{summary}</p>
        {params && (
          <table className="params">
            <tbody>
              {params.map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {body && <Code code={body} label="Request" />}
        {response && <Code code={response} label="Response" />}
      </div>
    </div>
  );
}
