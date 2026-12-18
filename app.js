(() => {
  "use strict";
  const cfg = window.WEDDING_CONFIG || {};
  const $ = (s) => document.querySelector(s);
  const fileInput = $("#fileInput"), dropzone = $("#dropzone");
  const selectedArea = $("#selectedArea"), previewGrid = $("#previewGrid");
  const uploadBtn = $("#uploadBtn"), uploadStatus = $("#uploadStatus");
  let selected = [], galleryItems = [], lightboxIndex = 0;

  const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const apiReady = () => Boolean(cfg.API_URL && /^https:\/\/script\.google\.com\/macros\/s\//.test(cfg.API_URL));
  function toast(message) {
    const el = $("#toast"); el.textContent = message; el.classList.add("show");
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove("show"), 3000);
  }
  function setStatus(message, progress) {
    uploadStatus.innerHTML = `${escapeHTML(message)}${progress === undefined ? "" : `<div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>`}`;
  }
  function renderPreviews() {
    selectedArea.hidden = selected.length === 0;
    $("#selectedCount").textContent = `${selected.length} dipilih`;
    previewGrid.innerHTML = "";
    selected.forEach((file, index) => {
      const url = URL.createObjectURL(file);
      const item = document.createElement("div"); item.className = "preview-item";
      const media = file.type.startsWith("video/") ? document.createElement("video") : document.createElement("img");
      media.src = url; if (media.tagName === "VIDEO") media.muted = true;
      const remove = document.createElement("button"); remove.className = "remove-preview"; remove.type = "button"; remove.textContent = "×"; remove.setAttribute("aria-label", "Remove file");
      remove.addEventListener("click", () => { selected.splice(index, 1); renderPreviews(); });
      item.append(media, remove); previewGrid.append(item);
    });
    $("#dropzone").style.display = selected.length ? "none" : "flex";
  }
  function addFiles(list) {
    const maxBytes = (Number(cfg.MAX_FILE_MB) || 15) * 1024 * 1024;
    const maxCount = Number(cfg.MAX_FILES_PER_UPLOAD) || 12;
    const valid = Array.from(list || []).filter(file => {
      if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) { toast(`${file.name}: jenis fail tidak disokong`); return false; }
      if (file.size > maxBytes) { toast(`${file.name}: exceeds ${cfg.MAX_FILE_MB || 15} MB`); return false; }
      return true;
    });
    selected = [...selected, ...valid].slice(0, maxCount);
    if (Array.from(list || []).length > maxCount) toast(`Maksimum ${maxCount} fail untuk setiap perkongsian.`);
    renderPreviews();
  }
  $("#browseBtn").addEventListener("click", () => fileInput.click());
  $("#cameraBtn").addEventListener("click", () => { fileInput.setAttribute("capture", "environment"); fileInput.click(); });
  fileInput.addEventListener("change", e => { addFiles(e.target.files); fileInput.value = ""; fileInput.removeAttribute("capture"); });
  $("#clearBtn").addEventListener("click", () => { selected = []; renderPreviews(); setStatus(""); });
  ["dragenter","dragover"].forEach(name => dropzone.addEventListener(name, e => { e.preventDefault(); dropzone.classList.add("dragover"); }));
  ["dragleave","drop"].forEach(name => dropzone.addEventListener(name, e => { e.preventDefault(); dropzone.classList.remove("dragover"); }));
  dropzone.addEventListener("drop", e => addFiles(e.dataTransfer.files));

  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
      reader.readAsDataURL(file);
    });
  }
  async function uploadOne(file, guestName) {
    const dataUrl = await readAsDataURL(file);
    const payload = { action:"upload", fileName:file.name, mimeType:file.type, data:dataUrl.split(",")[1], guestName };
    const response = await fetch(cfg.API_URL, { method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"}, body:JSON.stringify(payload), redirect:"follow" });
    if (!response.ok) throw new Error(`Upload failed (${response.status})`);
    const result = await response.json();
    if (!result.success) throw new Error(result.error || "Muat naik gagal");
    return result.item;
  }
  uploadBtn.addEventListener("click", async () => {
    if (!selected.length) return;
    if (!apiReady()) { setStatus("Sambungkan URL Apps Script dalam config.js sebelum berkongsi."); return; }
    const files = [...selected], name = $("#guestName").value.trim();
    uploadBtn.disabled = true; uploadBtn.textContent = "Sharing…";
    try {
      for (let i=0; i<files.length; i++) {
        setStatus(`Uploading ${i+1} of ${files.length} · ${files[i].name}`, Math.round(i/files.length*100));
        await uploadOne(files[i], name);
      }
      selected = []; renderPreviews(); $("#guestName").value = "";
      setStatus("Kenangan anda telah dikongsi! Terima kasih kerana menjadi sebahagian daripada hari istimewa kami.", 100);
      toast("Kenangan anda berjaya dikongsi ♡");
      closeUpload();
      await loadGallery();
    } catch (error) {
      setStatus(error.message || "Ada masalah. Sila cuba sekali lagi.");
    } finally {
      uploadBtn.disabled = false; uploadBtn.innerHTML = 'Share memories <span>↗</span>';
    }
  });

  async function loadGallery() {
    if (!apiReady()) {
      $("#galleryCount").textContent = "Galeri belum disediakan";
      $("#galleryGrid").innerHTML = '<div class="gallery-empty"><span class="empty-flower">✳</span><p>Connect Apps Script to start collecting memories.</p></div>';
      return;
    }
    try {
      const url = new URL(cfg.API_URL); url.searchParams.set("action","gallery"); url.searchParams.set("t",Date.now());
      const response = await fetch(url.toString(), {cache:"no-store"});
      const result = await response.json();
      if (!result.success) throw new Error(result.error || "Tidak dapat memuatkan galeri");
      galleryItems = result.items || [];
      renderGallery();
    } catch (error) {
      $("#galleryCount").textContent = "Galeri tidak tersedia";
      $("#galleryGrid").innerHTML = `<div class="gallery-empty"><span class="empty-flower">✳</span><p>${escapeHTML(error.message)}. Please refresh.</p></div>`;
    }
  }
  function renderGallery() {
    $("#galleryCount").textContent = `${galleryItems.length} ${galleryItems.length === 1 ? "memory" : "memories"} shared`;
    const grid = $("#galleryGrid"); grid.innerHTML = "";
    if (!galleryItems.length) {
      grid.innerHTML = '<div class="gallery-empty"><span class="empty-flower">✳</span><p>The first memory is waiting to be shared.</p></div>'; return;
    }
    galleryItems.forEach((item,index) => {
      const isVideo = String(item.mimeType || "").startsWith("video/");
      const card = document.createElement("article"); card.className = "gallery-item";
      const media = document.createElement(isVideo ? "video" : "img");
      media.src = item.thumbnailUrl || item.viewUrl; media.loading = "lazy";
      if (isVideo) { media.muted = true; media.playsInline = true; media.controls = false; }
      const tag = document.createElement("span"); tag.className = "media-tag"; tag.textContent = isVideo ? "VIDEO" : "FOTO";
      const meta = document.createElement("div"); meta.className = "item-meta";
      const who = document.createElement("span"); who.textContent = item.guestName || "Tetamu majlis";
      const date = document.createElement("span"); date.textContent = item.dateLabel || "";
      meta.append(who,date); card.append(media,tag,meta);
      card.addEventListener("click", () => openLightbox(index)); grid.append(card);
    });
  }
  function openLightbox(index) {
    lightboxIndex = index; const item = galleryItems[index], isVideo = String(item.mimeType || "").startsWith("video/");
    const content = $("#lightboxContent"); content.innerHTML = "";
    const media = document.createElement(isVideo ? "video" : "img");
    media.src = item.viewUrl; if (isVideo) { media.controls = true; media.autoplay = true; }
    content.append(media);
    $("#lightboxCaption").textContent = `${item.guestName || "Tetamu majlis"}${item.dateLabel ? " · " + item.dateLabel : ""}`;
    $("#lightbox").classList.add("open"); $("#lightbox").setAttribute("aria-hidden","false");
  }
  function closeLightbox() { $("#lightbox").classList.remove("open"); $("#lightbox").setAttribute("aria-hidden","true"); $("#lightboxContent").innerHTML = ""; }
  function moveLightbox(step) { openLightbox((lightboxIndex + step + galleryItems.length) % galleryItems.length); }
  $("#lightboxClose").addEventListener("click",closeLightbox);
  $("#lightboxPrev").addEventListener("click",() => moveLightbox(-1));
  $("#lightboxNext").addEventListener("click",() => moveLightbox(1));
  $("#lightbox").addEventListener("click",e => { if (e.target.id === "lightbox") closeLightbox(); });
  document.addEventListener("keydown",e => { if(e.key==="Escape") closeLightbox(); if(e.key==="ArrowLeft" && $("#lightbox").classList.contains("open")) moveLightbox(-1); if(e.key==="ArrowRight" && $("#lightbox").classList.contains("open")) moveLightbox(1); });
  $("#refreshBtn").addEventListener("click",loadGallery);


  const uploadOverlay = $("#uploadOverlay");
  function openUpload() { uploadOverlay.classList.add("open"); uploadOverlay.setAttribute("aria-hidden","false"); document.body.style.overflow="hidden"; }
  function closeUpload() { uploadOverlay.classList.remove("open"); uploadOverlay.setAttribute("aria-hidden","true"); document.body.style.overflow=""; }
  $("#openUploadBtn").addEventListener("click", openUpload);
  $("#closeUploadBtn").addEventListener("click", closeUpload);
  uploadOverlay.addEventListener("click", e => { if (e.target === uploadOverlay) closeUpload(); });

  const observer = new IntersectionObserver(entries => entries.forEach(entry => { if(entry.isIntersecting){entry.target.classList.add("visible");observer.unobserve(entry.target);}}),{threshold:.12});
  document.querySelectorAll(".reveal").forEach(el => observer.observe(el));
  loadGallery();
  if (cfg.GALLERY_REFRESH_MS) setInterval(loadGallery, Number(cfg.GALLERY_REFRESH_MS));
})();
