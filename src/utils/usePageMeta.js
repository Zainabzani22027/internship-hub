import { useEffect } from "react";

const SITE_URL = "https://internship-hub-zeta.vercel.app";

const setMetaContent = (selector, attributes, content) => {
  let element = document.head.querySelector(selector);

  if (!element) {
    element = document.createElement("meta");
    Object.entries(attributes).forEach(([key, value]) =>
      element.setAttribute(key, value)
    );
    document.head.appendChild(element);
  }

  element.setAttribute("content", content);
};

/*
|--------------------------------------------------------------------------
| PAGE METADATA
|--------------------------------------------------------------------------
| Updates the tags already declared in index.html (title, description,
| Open Graph) and manages the canonical URL and robots noindex for
| public pages, so each page has its own metadata without duplicates.
|--------------------------------------------------------------------------
*/

export const usePageMeta = ({
  title,
  description,
  path,
  noIndex = false,
}) => {
  useEffect(() => {
    document.title = title;

    if (description) {
      setMetaContent('meta[name="description"]', { name: "description" }, description);
      setMetaContent('meta[property="og:description"]', { property: "og:description" }, description);
    }

    setMetaContent('meta[property="og:title"]', { property: "og:title" }, title);

    let canonical = document.head.querySelector('link[rel="canonical"]');

    if (path) {
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.setAttribute("rel", "canonical");
        document.head.appendChild(canonical);
      }
      canonical.setAttribute("href", `${SITE_URL}${path}`);
      setMetaContent('meta[property="og:url"]', { property: "og:url" }, `${SITE_URL}${path}`);
    } else if (canonical) {
      canonical.remove();
    }

    let robots = document.head.querySelector('meta[name="robots"]');

    if (noIndex) {
      if (!robots) {
        robots = document.createElement("meta");
        robots.setAttribute("name", "robots");
        document.head.appendChild(robots);
      }
      robots.setAttribute("content", "noindex");
    } else if (robots) {
      robots.remove();
    }
  }, [title, description, path, noIndex]);
};
