(() => {
  const section = new URLSearchParams(location.search).get("section");
  const active = ["exams","homework","recordings"].includes(section) ? section : "";
  for (const item of document.querySelectorAll("[data-resource]")) {
    item.hidden = Boolean(active && item.dataset.resource !== active);
  }
  for (const link of document.querySelectorAll(".simple-tabs a")) {
    const target = new URL(link.href).searchParams.get("section") || "";
    if (target === active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
})();
