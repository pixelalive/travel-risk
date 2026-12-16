// All calls to our FastAPI backend go through api(). It adds the login token
// and turns error replies into readable messages.
export const API = "http://127.0.0.1:8000/api";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// FastAPI validation errors (422) arrive as a list: [{loc: ["body", "email"], msg: "..."}]
function readableError(data, status) {
  if (Array.isArray(data?.detail)) {
    return data.detail
      .map((d) => {
        const field = d.loc?.[d.loc.length - 1];
        return field && field !== "body" ? `${field}: ${d.msg}` : d.msg;
      })
      .join(". ");
  }
  if (typeof data?.detail === "string") return data.detail;
  return `Something went wrong (error ${status}). Please try again.`;
}

export async function api(path, { method = "GET", body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = localStorage.getItem("token");
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError("Can't reach the server. Is the backend (uvicorn) running?", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(readableError(data, res.status), res.status);
  return data;
}
