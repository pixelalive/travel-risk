// One place for every call to the FastAPI backend.
export const API = "http://127.0.0.1:8000/api";

export async function api(path, method = "GET", body) {
  const token = localStorage.getItem("token");
  const res = await fetch(API + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let message = "Please check your input";
    if (typeof data.detail === "string") message = data.detail;
    // FastAPI validation errors (422) arrive as a list like [{loc: [..., "password"], msg: "..."}]
    else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
      const field = data.detail[0].loc?.at(-1);
      message = `${typeof field === "string" ? `${field[0].toUpperCase()}${field.slice(1)}: ` : ""}${data.detail[0].msg}`;
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return data;
}
