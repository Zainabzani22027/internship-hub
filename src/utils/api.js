
// VITE_API_URL (optional) overrides the default backend URL.
const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000/api"
    : "https://internship-hub-backend-liard.vercel.app/api");

const PUBLIC_AUTH_ENDPOINTS = ["/auth/login", "/auth/register"];

/*
|--------------------------------------------------------------------------
| SESSION EXPIRY
|--------------------------------------------------------------------------
| When a request made with a token is rejected with 401 (expired token,
| password changed elsewhere, deleted account), the stored session is
| cleared and the user is sent to the login page.
|--------------------------------------------------------------------------
*/

const handleUnauthorized = (endpoint, token, response) => {
  if (
    response.status !== 401 ||
    !token ||
    PUBLIC_AUTH_ENDPOINTS.includes(endpoint)
  ) {
    return;
  }

  localStorage.removeItem("token");
  localStorage.removeItem("user");

  if (window.location.pathname !== "/login") {
    window.location.assign("/login");
  }
};

const request = async (endpoint, options = {}) => {
  const token = localStorage.getItem("token");

  const headers = {
    ...(options.body
      ? { "Content-Type": "application/json" }
      : {}),
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(
    `${API_BASE_URL}${endpoint}`,
    {
      ...options,
      headers,
    }
  );

  let data;

  try {
    data = await response.json();
  } catch {
    data = {
      success: false,
      message: "Invalid server response.",
    };
  }

  if (!response.ok) {
    handleUnauthorized(endpoint, token, response);

    throw new Error(
      data.message ||
        "Something went wrong with the API request."
    );
  }

  return data;
};

export const apiGet = async (endpoint) => {
  return request(endpoint, {
    method: "GET",
  });
};

export const apiPost = async (endpoint, body = {}) => {
  return request(endpoint, {
    method: "POST",
    body: JSON.stringify(body),
  });
};

export const apiPut = async (endpoint, body = {}) => {
  return request(endpoint, {
    method: "PUT",
    body: JSON.stringify(body),
  });
};

export const apiDelete = async (endpoint) => {
  return request(endpoint, {
    method: "DELETE",
  });
};

export const apiUpload = async (endpoint, formData) => {
  const token = localStorage.getItem("token");
  const headers = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(
    `${API_BASE_URL}${endpoint}`,
    {
      method: "POST",
      headers,
      body: formData,
    }
  );

  let data;

  try {
    data = await response.json();
  } catch {
    data = {
      success: false,
      message: "Invalid server response.",
    };
  }

  if (!response.ok) {
    handleUnauthorized(endpoint, token, response);

    throw new Error(
      data.message ||
        "Something went wrong with the file upload."
    );
  }

  return data;
};

export { API_BASE_URL };