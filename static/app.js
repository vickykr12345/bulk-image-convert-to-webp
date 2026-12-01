// Bulk WebP Optimizer Web Studio - Frontend Application
document.addEventListener("DOMContentLoaded", () => {
  // DOM Elements
  const sourceInput = document.getElementById("sourceInput");
  const outputInput = document.getElementById("outputInput");
  const browseSourceBtn = document.getElementById("browseSourceBtn");
  const browseOutputBtn = document.getElementById("browseOutputBtn");
  const scanSourceBtn = document.getElementById("scanSourceBtn");
  const openOutputFolderBtn = document.getElementById("openOutputFolderBtn");
  const sourceScanBadge = document.getElementById("sourceScanBadge");
  const sourceDetails = document.getElementById("sourceDetails");
  const outputDetails = document.getElementById("outputDetails");

  const presetSelect = document.getElementById("presetSelect");
  const applyPresetBtn = document.getElementById("applyPresetBtn");

  const qualitySlider = document.getElementById("qualitySlider");
  const qualityValDisplay = document.getElementById("qualityValDisplay");
  const maxWidthSelect = document.getElementById("maxWidthSelect");
  const overwriteCheck = document.getElementById("overwriteCheck");
  const losslessCheck = document.getElementById("losslessCheck");
  const stripExifCheck = document.getElementById("stripExifCheck");

  // Metrics Elements
  const metricTotalFiles = document.getElementById("metricTotalFiles");
  const metricExtBreakdown = document.getElementById("metricExtBreakdown");
  const metricBeforeSize = document.getElementById("metricBeforeSize");
  const metricBeforeSub = document.getElementById("metricBeforeSub");
  const metricAfterSize = document.getElementById("metricAfterSize");
  const metricAfterSub = document.getElementById("metricAfterSub");
  const metricSavedSize = document.getElementById("metricSavedSize");
  const metricSavedPercent = document.getElementById("metricSavedPercent");
  const metricSavedSub = document.getElementById("metricSavedSub");

  // Controls & Progress
  const startConvertBtn = document.getElementById("startConvertBtn");
  const pauseConvertBtn = document.getElementById("pauseConvertBtn");
  const resumeConvertBtn = document.getElementById("resumeConvertBtn");
  const cancelConvertBtn = document.getElementById("cancelConvertBtn");
  const downloadReportBtn = document.getElementById("downloadReportBtn");

  const jobStatusBadge = document.getElementById("jobStatusBadge");
  const currentFileTicker = document.getElementById("currentFileTicker");
  const progressPercentageText = document.getElementById("progressPercentageText");
  const progressBarFill = document.getElementById("progressBarFill");
  const progressCounts = document.getElementById("progressCounts");
  const progressTime = document.getElementById("progressTime");

  // Table & Logs
  const tableCountBadge = document.getElementById("tableCountBadge");
  const tableSearchInput = document.getElementById("tableSearchInput");
  const tableBody = document.getElementById("tableBody");
  const filterTabs = document.querySelectorAll(".filter-tab");
  const logsConsole = document.getElementById("logsConsole");
  const themeToggleBtn = document.getElementById("themeToggleBtn");

  // Modal Elements
  const comparisonModal = document.getElementById("comparisonModal");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const modalCloseBtnFooter = document.getElementById("modalCloseBtnFooter");
  const modalFileName = document.getElementById("modalFileName");
  const modalStats = document.getElementById("modalStats");
  const modalWebpImage = document.getElementById("modalWebpImage");
  const modalOriginalImage = document.getElementById("modalOriginalImage");
  const comparisonContainer = document.getElementById("comparisonContainer");
  const beforeWrapper = document.getElementById("beforeWrapper");
  const sliderHandle = document.getElementById("sliderHandle");

  // State
  let scannedData = null;
  let pollTimer = null;
  let allItems = [];
  let currentFilter = "all";
  let activeJobStatus = "idle";
  let debounceScanTimer = null;

  // 1. Initial Load: Presets & Theme
  loadPresets();
  initTheme();

  function initTheme() {
    const savedTheme = localStorage.getItem("webp_theme") || "dark";
    if (savedTheme === "light") {
      document.documentElement.setAttribute("data-theme", "light");
    }
    themeToggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("webp_theme", next);
    });
  }

  async function loadPresets() {
    try {
      const res = await fetch("/api/quick-presets");
      const data = await res.json();
      if (data.success && data.presets && data.presets.length > 0) {
        presetSelect.innerHTML = `<option value="">Choose a local web project (${data.presets.length} found)...</option>`;
        data.presets.forEach(p => {
          const opt = document.createElement("option");
          opt.value = JSON.stringify({ source: p.source, output: p.output });
          opt.textContent = `${p.label} [${p.source}]`;
          presetSelect.appendChild(opt);
        });

        // Auto select first preset if inputs are empty
        if (!sourceInput.value && data.presets[0]) {
          sourceInput.value = data.presets[0].source;
          outputInput.value = data.presets[0].output;
          triggerScan();
        }
      }
    } catch (e) {
      console.warn("Could not load presets:", e);
    }
  }

  applyPresetBtn.addEventListener("click", () => {
    if (!presetSelect.value) return;
    try {
      const config = JSON.parse(presetSelect.value);
      sourceInput.value = config.source;
      outputInput.value = config.output;
      triggerScan();
    } catch (e) {
      console.error(e);
    }
  });

  // 2. Folder Browsing & Path Updates
  browseSourceBtn.addEventListener("click", async () => {
    browseSourceBtn.disabled = true;
    browseSourceBtn.textContent = "Selecting...";
    try {
      const res = await fetch("/api/browse-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_path: sourceInput.value, title: "Select Source Folder with Images" })
      });
      const data = await res.json();
      if (data.success && data.selected_path) {
        sourceInput.value = data.selected_path;
        // Auto suggest output if empty
        if (!outputInput.value) {
          outputInput.value = data.selected_path + "\\webp-optimized";
        }
        triggerScan();
      }
    } catch (e) {
      console.error(e);
    } finally {
      browseSourceBtn.disabled = false;
      browseSourceBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg> <span>Browse...</span>`;
    }
  });

  browseOutputBtn.addEventListener("click", async () => {
    browseOutputBtn.disabled = true;
    browseOutputBtn.textContent = "Selecting...";
    try {
      const res = await fetch("/api/browse-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_path: outputInput.value, title: "Select Destination Folder for WebP" })
      });
      const data = await res.json();
      if (data.success && data.selected_path) {
        outputInput.value = data.selected_path;
        triggerScan();
      }
    } catch (e) {
      console.error(e);
    } finally {
      browseOutputBtn.disabled = false;
      browseOutputBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg> <span>Browse...</span>`;
    }
  });

  openOutputFolderBtn.addEventListener("click", async () => {
    const path = outputInput.value.trim();
    if (!path) return;
    try {
      const res = await fetch("/api/open-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder_path: path })
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.error || "Unable to open folder.");
      }
    } catch (e) {
      console.error(e);
    }
  });

  sourceInput.addEventListener("input", () => {
    clearTimeout(debounceScanTimer);
    debounceScanTimer = setTimeout(triggerScan, 600);
  });

  outputInput.addEventListener("input", () => {
    clearTimeout(debounceScanTimer);
    debounceScanTimer = setTimeout(triggerScan, 600);
  });

  scanSourceBtn.addEventListener("click", triggerScan);

  // 3. Folder Scan & Before Conversion Sizing
  async function triggerScan() {
    const src = sourceInput.value.trim();
    const out = outputInput.value.trim();
    if (!src) return;

    sourceScanBadge.textContent = "Scanning...";
    sourceScanBadge.className = "badge-tag";

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: src, output: out })
      });
      const data = await res.json();
      scannedData = data;

      if (!data.valid) {
        sourceScanBadge.textContent = "Invalid Directory";
        sourceScanBadge.className = "badge-tag";
        sourceDetails.innerHTML = `<span style="color: var(--accent-rose)">${data.error}</span>`;
        resetMetrics();
        return;
      }

      sourceScanBadge.textContent = `✔ ${data.files_count} images`;
      sourceScanBadge.className = "badge-tag safe-tag";

      // Build breakdown string
      const extList = Object.entries(data.extensions || {})
        .map(([ext, count]) => `${ext.toUpperCase()}: ${count}`)
        .join(" | ");

      let skippedInfo = "";
      if (data.skipped_files_count > 0) {
        const skippedSummary = Object.entries(data.skipped_extensions || {})
          .slice(0, 3)
          .map(([ext, s]) => `${s.count} ${ext.toUpperCase()} (${s.size_formatted})`)
          .join(", ");
        skippedInfo = `
          <div style="margin-top: 6px; padding-top: 6px; border-top: 1px dashed var(--border-color); font-size: 0.74rem;">
            ℹ️ <span style="color: var(--text-secondary);">Folder has <strong>${data.folder_total_files.toLocaleString()} total files</strong> (${data.folder_total_size_formatted}). 
            <strong>${data.skipped_files_count} non-image files</strong> (${data.skipped_size_formatted}) are excluded: <span style="color: var(--accent-amber);">${skippedSummary}</span>.</span>
          </div>
        `;
      }

      sourceDetails.innerHTML = `
        <div>
          <strong>${data.files_count.toLocaleString()} convertible images</strong> found across <strong>${data.subfolders_count} subfolders</strong>. 
          Total image size: <strong style="color: var(--accent-amber);">${data.total_size_formatted}</strong>.
        </div>
        ${skippedInfo}
      `;

      if (out) {
        outputDetails.innerHTML = `Output target: <span style="font-family: var(--font-mono);">${data.output_path}</span>` +
          (data.already_converted_count > 0 
            ? ` (${data.already_converted_count} WebP files already present, ${data.output_existing_size_formatted})` 
            : ` (Ready to receive WebP assets)`);
      }

      // Update Key Metrics Display
      metricTotalFiles.textContent = data.files_count.toLocaleString();
      metricExtBreakdown.textContent = extList || "No supported images";
      
      // BEFORE CONVERSION FILE SIZE
      metricBeforeSize.textContent = data.total_size_formatted;
      metricBeforeSub.textContent = data.skipped_files_count > 0
        ? `Images only (excludes ${data.skipped_files_count} videos/non-images)`
        : `${data.total_bytes.toLocaleString()} bytes before conversion`;

      // If already converted files exist, reflect them
      if (data.already_converted_count > 0 && activeJobStatus === "idle") {
        metricAfterSize.textContent = data.output_existing_size_formatted;
        metricAfterSub.textContent = `${data.already_converted_count} existing WebP outputs`;
      } else if (activeJobStatus === "idle") {
        metricAfterSize.textContent = "0 B";
        metricAfterSub.textContent = "Pending conversion run";
        metricSavedSize.textContent = "0 B";
        metricSavedPercent.textContent = "0%";
      }

    } catch (e) {
      console.error(e);
      sourceScanBadge.textContent = "Scan Error";
    }
  }

  function resetMetrics() {
    metricTotalFiles.textContent = "0";
    metricExtBreakdown.textContent = "No files loaded";
    metricBeforeSize.textContent = "0 B";
    metricBeforeSub.textContent = "Original file size on disk";
    metricAfterSize.textContent = "0 B";
    metricAfterSub.textContent = "WebP compressed size";
    metricSavedSize.textContent = "0 B";
    metricSavedPercent.textContent = "0%";
  }

  // 4. Quality Slider & Presets
  qualitySlider.addEventListener("input", (e) => {
    qualityValDisplay.textContent = `${e.target.value}%`;
    document.querySelectorAll(".chip").forEach(c => {
      c.classList.toggle("active", c.dataset.quality === e.target.value);
    });
  });

  document.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => {
      const q = chip.dataset.quality;
      qualitySlider.value = q;
      qualityValDisplay.textContent = `${q}%`;
      document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
    });
  });

  // 5. Conversion Actions
  startConvertBtn.addEventListener("click", startConversion);
  pauseConvertBtn.addEventListener("click", pauseConversion);
  resumeConvertBtn.addEventListener("click", resumeConversion);
  cancelConvertBtn.addEventListener("click", cancelConversion);
  downloadReportBtn.addEventListener("click", () => {
    window.location.href = "/api/download-report";
  });

  async function startConversion() {
    const src = sourceInput.value.trim();
    const out = outputInput.value.trim();

    if (!src) {
      alert("Please provide or browse to a valid Source folder.");
      return;
    }
    if (!out) {
      alert("Please specify a Destination folder for WebP output.");
      return;
    }

    const payload = {
      source: src,
      output: out,
      quality: parseInt(qualitySlider.value, 10),
      overwrite: overwriteCheck.checked,
      lossless: losslessCheck.checked,
      strip_exif: stripExifCheck.checked,
      max_width: parseInt(maxWidthSelect.value, 10),
      compression_method: 4
    };

    try {
      startConvertBtn.disabled = true;
      const res = await fetch("/api/start-conversion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.error || "Failed to start conversion.");
        startConvertBtn.disabled = false;
        return;
      }

      // UI state transition
      activeJobStatus = "running";
      updateControlsState("running");
      allItems = [];
      renderTable([]);
      addLogEntry("Batch conversion started...");

      // Start polling
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(pollProgress, 400);

    } catch (e) {
      console.error(e);
      startConvertBtn.disabled = false;
    }
  }

  async function pauseConversion() {
    try {
      await fetch("/api/pause-conversion", { method: "POST" });
      updateControlsState("paused");
    } catch (e) {
      console.error(e);
    }
  }

  async function resumeConversion() {
    try {
      await fetch("/api/resume-conversion", { method: "POST" });
      updateControlsState("running");
    } catch (e) {
      console.error(e);
    }
  }

  async function cancelConversion() {
    if (!confirm("Are you sure you want to stop the ongoing batch conversion?")) return;
    try {
      await fetch("/api/cancel-conversion", { method: "POST" });
      updateControlsState("cancelled");
    } catch (e) {
      console.error(e);
    }
  }

  function updateControlsState(status) {
    activeJobStatus = status;
    jobStatusBadge.textContent = status.toUpperCase();
    jobStatusBadge.className = `progress-status-badge status-${status}`;

    if (status === "running") {
      startConvertBtn.style.display = "none";
      pauseConvertBtn.style.display = "inline-flex";
      resumeConvertBtn.style.display = "none";
      cancelConvertBtn.style.display = "inline-flex";
      downloadReportBtn.disabled = true;
    } else if (status === "paused") {
      startConvertBtn.style.display = "none";
      pauseConvertBtn.style.display = "none";
      resumeConvertBtn.style.display = "inline-flex";
      cancelConvertBtn.style.display = "inline-flex";
    } else {
      // completed, cancelled, failed, idle
      startConvertBtn.style.display = "inline-flex";
      startConvertBtn.disabled = false;
      pauseConvertBtn.style.display = "none";
      resumeConvertBtn.style.display = "none";
      cancelConvertBtn.style.display = "none";
      downloadReportBtn.disabled = false;
    }
  }

  // 6. Polling & Telemetry Updates
  async function pollProgress() {
    try {
      const res = await fetch("/api/progress");
      const p = await res.json();

      if (!p) return;

      // Update progress bar
      progressBarFill.style.width = `${p.progress_percent}%`;
      progressPercentageText.textContent = `${p.progress_percent}%`;
      progressCounts.textContent = `Processed: ${p.processed_count} / ${p.total_files} (Converted: ${p.converted_count}, Skipped: ${p.skipped_count}, Failed: ${p.failed_count})`;
      progressTime.textContent = `Elapsed: ${p.elapsed_seconds}s | Remaining: ${p.remaining_seconds > 0 ? p.remaining_seconds + 's' : '--'}`;

      if (p.current_file) {
        currentFileTicker.textContent = `Processing: ${p.current_file}`;
      }

      // CRITICAL METRICS: Before vs After file size updates
      if (p.total_source_bytes_all > 0) {
        metricBeforeSize.textContent = p.total_source_size_formatted;
      }
      metricAfterSize.textContent = p.processed_output_formatted;
      metricAfterSub.textContent = `${p.processed_output_bytes.toLocaleString()} bytes generated`;

      // SAVINGS
      metricSavedSize.textContent = p.saved_bytes_formatted;
      metricSavedPercent.textContent = `-${p.saved_percent}%`;
      metricSavedSub.textContent = `Saved from ${p.processed_source_formatted} processed`;

      // Logs
      if (p.recent_logs && p.recent_logs.length > 0) {
        updateLogsConsole(p.recent_logs);
      }

      // Table Items
      if (p.recent_items && p.recent_items.length > 0) {
        mergeRecentItems(p.recent_items);
      }

      // Completion check
      if (["completed", "cancelled", "failed"].includes(p.status)) {
        clearInterval(pollTimer);
        pollTimer = null;
        updateControlsState(p.status);
        currentFileTicker.textContent = p.status === "completed" 
          ? `🎉 Conversion complete! ${p.converted_count} files optimized.` 
          : `Batch stopped: ${p.status}.`;

        // Fetch full dataset for complete table
        fetchAllItems();
      }

    } catch (e) {
      console.warn("Polling error:", e);
    }
  }

  async function fetchAllItems() {
    try {
      const res = await fetch("/api/all-items");
      const data = await res.json();
      if (data.items) {
        allItems = data.items;
        renderTable(allItems);
      }
    } catch (e) {
      console.error(e);
    }
  }

  function mergeRecentItems(newItems) {
    const existingIds = new Set(allItems.map(i => i.index));
    let added = false;
    newItems.forEach(item => {
      if (!existingIds.has(item.index)) {
        allItems.push(item);
        added = true;
      }
    });
    if (added) {
      renderTable(allItems);
    }
  }

  // 7. Table Rendering, Filter & Search
  tableSearchInput.addEventListener("input", () => {
    renderTable(allItems);
  });

  filterTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      filterTabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      currentFilter = tab.dataset.filter;
      renderTable(allItems);
    });
  });

  function renderTable(items) {
    const query = tableSearchInput.value.trim().toLowerCase();
    const filtered = items.filter(item => {
      const matchesFilter = currentFilter === "all" || item.status === currentFilter;
      const matchesSearch = !query || item.rel_path.toLowerCase().includes(query) || item.message.toLowerCase().includes(query);
      return matchesFilter && matchesSearch;
    });

    tableCountBadge.textContent = `${filtered.length} of ${items.length} files`;

    if (filtered.length === 0) {
      tableBody.innerHTML = `
        <tr class="empty-row">
          <td colspan="7">
            ${items.length === 0 
              ? 'No conversion activity yet. Click "Start Batch Conversion" above.' 
              : 'No images match the current filter or search criteria.'}
          </td>
        </tr>
      `;
      return;
    }

    // Render table rows (showing newest first or index order)
    const rowsHtml = filtered.map(item => {
      const isConverted = item.status === "converted";
      const savingsClass = item.saved_bytes > 0 ? "savings-tag" : "savings-tag negative";
      const savingsDisplay = item.saved_bytes > 0 
        ? `-${item.saved_percent}% <small style="color:var(--text-muted)">(${item.saved_bytes_formatted})</small>` 
        : `0%`;

      return `
        <tr>
          <td style="color: var(--text-muted); font-family: var(--font-mono);">${item.index}</td>
          <td class="file-name-cell" title="${escapeHtml(item.source_file)}">
            <strong>${escapeHtml(item.rel_path)}</strong>
          </td>
          <td class="mono-cell" style="color: var(--accent-amber);">${item.source_size_formatted}</td>
          <td class="mono-cell" style="color: var(--accent-emerald);">${item.output_size_formatted || '--'}</td>
          <td class="${savingsClass}">${savingsDisplay}</td>
          <td>
            <span class="status-pill status-${item.status}">${item.status}</span>
          </td>
          <td style="text-align: center;">
            ${isConverted ? `
              <button class="btn btn-secondary btn-icon" style="width: 28px; height: 28px; margin: 0 auto;" 
                onclick="window.openComparisonModal('${encodeURIComponent(item.source_file)}', '${encodeURIComponent(item.output_file)}', '${escapeHtml(item.rel_path)}', '${item.source_size_formatted}', '${item.output_size_formatted}', '${item.saved_percent}%')">
                🔍
              </button>
            ` : `<span style="color:var(--text-muted)">--</span>`}
          </td>
        </tr>
      `;
    }).join("");

    tableBody.innerHTML = rowsHtml;
  }

  function escapeHtml(str) {
    if (!str) return "";
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function addLogEntry(text) {
    const entry = document.createElement("div");
    entry.className = "log-entry";
    entry.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
    logsConsole.appendChild(entry);
    logsConsole.scrollTop = logsConsole.scrollHeight;
  }

  function updateLogsConsole(recentLogs) {
    if (!recentLogs || recentLogs.length === 0) return;
    logsConsole.innerHTML = recentLogs.map(l => `<div class="log-entry">${escapeHtml(l)}</div>`).join("");
    logsConsole.scrollTop = logsConsole.scrollHeight;
  }

  // 8. Interactive Before vs After Split Image Comparison Modal
  window.openComparisonModal = function(encodedSrc, encodedDest, relPath, srcSize, outSize, savingsPercent) {
    const srcPath = decodeURIComponent(encodedSrc);
    const destPath = decodeURIComponent(encodedDest);

    modalFileName.textContent = relPath;
    modalStats.textContent = `Original: ${srcSize} → WebP: ${outSize} (Saved ${savingsPercent})`;

    modalOriginalImage.src = srcPath.startsWith("/api/") ? srcPath : `/api/serve-image?path=${encodeURIComponent(srcPath)}`;
    modalWebpImage.src = destPath.startsWith("/api/") ? destPath : `/api/serve-image?path=${encodeURIComponent(destPath)}`;

    // Reset split slider to 50%
    setSliderPosition(50);

    comparisonModal.style.display = "flex";

    // Ensure image alignment once loaded
    modalWebpImage.onload = syncSliderWidths;
    modalOriginalImage.onload = syncSliderWidths;
  };

  function syncSliderWidths() {
    const containerW = comparisonContainer.offsetWidth;
    if (containerW > 0) {
      modalOriginalImage.style.width = `${containerW}px`;
    }
  }

  window.addEventListener("resize", syncSliderWidths);

  function setSliderPosition(percent) {
    percent = Math.max(0, Math.min(100, percent));
    beforeWrapper.style.width = `${percent}%`;
    sliderHandle.style.left = `${percent}%`;
  }

  let isDragging = false;
  sliderHandle.addEventListener("mousedown", () => isDragging = true);
  window.addEventListener("mouseup", () => isDragging = false);
  window.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    const rect = comparisonContainer.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percent = (x / rect.width) * 100;
    setSliderPosition(percent);
  });

  // Touch support for slider
  sliderHandle.addEventListener("touchstart", () => isDragging = true, { passive: true });
  window.addEventListener("touchend", () => isDragging = false);
  window.addEventListener("touchmove", (e) => {
    if (!isDragging || !e.touches[0]) return;
    const rect = comparisonContainer.getBoundingClientRect();
    const x = e.touches[0].clientX - rect.left;
    const percent = (x / rect.width) * 100;
    setSliderPosition(percent);
  }, { passive: true });

  closeModalBtn.addEventListener("click", () => comparisonModal.style.display = "none");
  modalCloseBtnFooter.addEventListener("click", () => comparisonModal.style.display = "none");
  comparisonModal.addEventListener("click", (e) => {
    if (e.target === comparisonModal) comparisonModal.style.display = "none";
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") comparisonModal.style.display = "none";
  });

  // ==========================================
  // 9. Mode Switching (Folder vs Drag & Drop)
  // ==========================================
  const modeFolderTab = document.getElementById("modeFolderTab");
  const modeDragDropTab = document.getElementById("modeDragDropTab");
  const folderModePresetsContainer = document.getElementById("folderModePresetsContainer");
  const folderModeActionContainer = document.getElementById("folderModeActionContainer");
  const dragDropModeView = document.getElementById("dragDropModeView");

  // Drag & Drop Elements
  const dropArea = document.getElementById("dropArea");
  const filePickerInput = document.getElementById("filePickerInput");
  const browseFilesBtn = document.getElementById("browseFilesBtn");
  const pendingFilesSection = document.getElementById("pendingFilesSection");
  const pendingCountText = document.getElementById("pendingCountText");
  const clearFilesBtn = document.getElementById("clearFilesBtn");
  const convertFilesBtn = document.getElementById("convertFilesBtn");
  const pendingFilesGrid = document.getElementById("pendingFilesGrid");
  const dropResultsCard = document.getElementById("dropResultsCard");
  const dropStatsPill = document.getElementById("dropStatsPill");
  const dropResultsBody = document.getElementById("dropResultsBody");
  const downloadAllZipBtn = document.getElementById("downloadAllZipBtn");

  let pendingFilesList = [];
  let dragDropResults = [];

  function formatBytesJS(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  }

  modeFolderTab.addEventListener("click", () => {
    modeFolderTab.classList.add("active");
    modeDragDropTab.classList.remove("active");
    folderModePresetsContainer.style.display = "block";
    folderModeActionContainer.style.display = "block";
    dragDropModeView.style.display = "none";

    // Restore Folder Mode metrics
    if (scannedData && scannedData.valid) {
      metricTotalFiles.textContent = scannedData.files_count.toLocaleString();
      const extList = Object.entries(scannedData.extensions || {}).map(([e, c]) => `${e.toUpperCase()}: ${c}`).join(" | ");
      metricExtBreakdown.textContent = extList || "No supported images";
      metricBeforeSize.textContent = scannedData.total_size_formatted;
      metricBeforeSub.textContent = scannedData.skipped_files_count > 0 
        ? `Images only (excludes ${scannedData.skipped_files_count} videos/non-images)`
        : `${scannedData.total_bytes.toLocaleString()} bytes before conversion`;
      metricAfterSize.textContent = "0 B";
      metricAfterSub.textContent = "Pending conversion run";
      metricSavedSize.textContent = "0 B";
      metricSavedPercent.textContent = "0%";
    }
  });

  modeDragDropTab.addEventListener("click", () => {
    modeDragDropTab.classList.add("active");
    modeFolderTab.classList.remove("active");
    folderModePresetsContainer.style.display = "none";
    folderModeActionContainer.style.display = "none";
    dragDropModeView.style.display = "block";

    updateDragDropMetrics();
  });

  // ==========================================
  // 10. Drag & Drop File Handling
  // ==========================================
  browseFilesBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    filePickerInput.click();
  });

  dropArea.addEventListener("click", () => {
    filePickerInput.click();
  });

  filePickerInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files.length > 0) {
      addFilesToQueue(Array.from(e.target.files));
      filePickerInput.value = ""; // reset
    }
  });

  ["dragenter", "dragover"].forEach(evtName => {
    dropArea.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropArea.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach(evtName => {
    dropArea.addEventListener(evtName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropArea.classList.remove("dragover");
    });
  });

  dropArea.addEventListener("drop", (e) => {
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length > 0) {
      addFilesToQueue(Array.from(dt.files));
    }
  });

  // Support global drag & drop onto the page
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    if (!dropArea.contains(e.target)) {
      e.preventDefault();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        modeDragDropTab.click();
        addFilesToQueue(Array.from(e.dataTransfer.files));
      }
    }
  });

  function addFilesToQueue(files) {
    const validExts = [".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".gif", ".webp", ".avif", ".jfif"];
    const filtered = files.filter(f => {
      const ext = "." + f.name.split(".").pop().toLowerCase();
      return validExts.includes(ext);
    });

    if (filtered.length === 0) {
      alert("No supported image files detected. Please drop JPG, PNG, GIF, WebP, AVIF, or BMP files.");
      return;
    }

    // Append to list avoiding exact duplicate references
    filtered.forEach(file => {
      if (!pendingFilesList.some(p => p.name === file.name && p.size === file.size)) {
        pendingFilesList.push(file);
      }
    });

    renderPendingFiles();
  }

  function renderPendingFiles() {
    if (pendingFilesList.length === 0) {
      pendingFilesSection.style.display = "none";
      updateDragDropMetrics();
      return;
    }

    pendingFilesSection.style.display = "block";
    const totalBytes = pendingFilesList.reduce((sum, f) => sum + f.size, 0);
    pendingCountText.textContent = `${pendingFilesList.length} image${pendingFilesList.length > 1 ? "s" : ""} selected (${formatBytesJS(totalBytes)})`;

    pendingFilesGrid.innerHTML = pendingFilesList.map((f, i) => `
      <div class="pending-file-chip">
        <span class="pending-file-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
        <span class="pending-file-size">${formatBytesJS(f.size)}</span>
        <button type="button" class="pending-remove-btn" onclick="window.removePendingFile(${i})">✕</button>
      </div>
    `).join("");

    updateDragDropMetrics();
  }

  window.removePendingFile = function(index) {
    pendingFilesList.splice(index, 1);
    renderPendingFiles();
  };

  clearFilesBtn.addEventListener("click", () => {
    pendingFilesList = [];
    renderPendingFiles();
  });

  function updateDragDropMetrics(convertedResponse = null) {
    if (convertedResponse) {
      metricTotalFiles.textContent = convertedResponse.total_files.toLocaleString();
      metricExtBreakdown.textContent = `${convertedResponse.total_files} images converted`;
      metricBeforeSize.textContent = convertedResponse.total_original_formatted;
      metricBeforeSub.textContent = `${convertedResponse.total_original_bytes.toLocaleString()} bytes before conversion`;
      metricAfterSize.textContent = convertedResponse.total_webp_formatted;
      metricAfterSub.textContent = `${convertedResponse.total_webp_bytes.toLocaleString()} bytes WebP`;
      metricSavedSize.textContent = convertedResponse.saved_formatted;
      metricSavedPercent.textContent = `-${convertedResponse.saved_percent}%`;
      metricSavedSub.textContent = `Bandwidth saved`;
      return;
    }

    if (pendingFilesList.length > 0) {
      const totalBytes = pendingFilesList.reduce((sum, f) => sum + f.size, 0);
      metricTotalFiles.textContent = pendingFilesList.length.toLocaleString();
      metricExtBreakdown.textContent = `${pendingFilesList.length} files queued`;
      metricBeforeSize.textContent = formatBytesJS(totalBytes);
      metricBeforeSub.textContent = `${totalBytes.toLocaleString()} bytes ready to convert`;
      metricAfterSize.textContent = "Pending";
      metricAfterSub.textContent = "Click Convert below";
      metricSavedSize.textContent = "0 B";
      metricSavedPercent.textContent = "0%";
    } else {
      metricTotalFiles.textContent = "0";
      metricExtBreakdown.textContent = "Drop images above";
      metricBeforeSize.textContent = "0 B";
      metricBeforeSub.textContent = "No images selected";
      metricAfterSize.textContent = "0 B";
      metricAfterSub.textContent = "WebP size";
      metricSavedSize.textContent = "0 B";
      metricSavedPercent.textContent = "0%";
    }
  }

  // ==========================================
  // 11. Quick Convert Upload Execution
  // ==========================================
  convertFilesBtn.addEventListener("click", async () => {
    if (pendingFilesList.length === 0) return;

    convertFilesBtn.disabled = true;
    convertFilesBtn.innerHTML = `
      <svg class="spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle>
        <path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"></path>
      </svg>
      <span>Converting ${pendingFilesList.length} image${pendingFilesList.length > 1 ? "s" : ""}...</span>
    `;

    const formData = new FormData();
    pendingFilesList.forEach(file => {
      formData.append("files", file);
    });

    formData.append("quality", qualitySlider.value);
    formData.append("lossless", losslessCheck.checked ? "true" : "false");
    formData.append("strip_exif", stripExifCheck.checked ? "true" : "false");
    formData.append("max_width", maxWidthSelect.value);

    try {
      const res = await fetch("/api/convert-files", {
        method: "POST",
        body: formData
      });
      const data = await res.json();

      if (!data.success) {
        alert(data.error || "Conversion failed.");
        return;
      }

      dragDropResults = data.files || [];
      renderDropResults(data);
      updateDragDropMetrics(data);

      // Clear pending queue after successful conversion
      pendingFilesList = [];
      pendingFilesSection.style.display = "none";

    } catch (e) {
      console.error(e);
      alert("Error during conversion. Check server console.");
    } finally {
      convertFilesBtn.disabled = false;
      convertFilesBtn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <polygon points="5 3 19 12 5 21 5 3"></polygon>
        </svg>
        <span>Convert Files to WebP</span>
      `;
    }
  });

  function renderDropResults(data) {
    dropResultsCard.style.display = "block";
    dropStatsPill.textContent = `${data.files.length} images converted`;

    if (data.zip_url) {
      downloadAllZipBtn.href = data.zip_url;
      downloadAllZipBtn.style.display = "inline-flex";
    } else {
      downloadAllZipBtn.style.display = "none";
    }

    dropResultsBody.innerHTML = data.files.map((item, idx) => {
      const isOk = item.status === "converted";
      const savingsDisplay = isOk 
        ? `<strong style="color: var(--accent-emerald);">-${item.saved_percent}%</strong> <small style="color:var(--text-muted)">(${item.saved_formatted})</small>`
        : `<span style="color: var(--accent-rose);">Failed</span>`;

      return `
        <tr>
          <td style="color: var(--text-muted); font-family: var(--font-mono);">${idx + 1}</td>
          <td class="file-name-cell">
            ${isOk ? `<img src="${item.webp_preview_url}" class="drop-img-thumb" alt="thumb">` : ""}
            <strong>${escapeHtml(item.original_name)}</strong>
            <div style="font-size: 0.72rem; color: var(--text-muted);">↳ ${escapeHtml(item.webp_name)}</div>
          </td>
          <td class="mono-cell" style="color: var(--accent-amber);">${item.original_formatted}</td>
          <td class="mono-cell" style="color: var(--accent-emerald);">${item.webp_formatted}</td>
          <td>${savingsDisplay}</td>
          <td style="text-align: center;">
            ${isOk ? `
              <button class="btn btn-secondary btn-icon" style="width: 28px; height: 28px; margin: 0 auto;" 
                onclick="window.openComparisonModal('${item.orig_preview_url}', '${item.webp_preview_url}', '${escapeHtml(item.original_name)}', '${item.original_formatted}', '${item.webp_formatted}', '${item.saved_percent}%')">
                🔍
              </button>
            ` : `<span style="color:var(--text-muted)">--</span>`}
          </td>
          <td style="text-align: right;">
            ${isOk ? `
              <a href="${item.download_url}" download="${escapeHtml(item.webp_name)}" class="btn btn-primary btn-sm">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
                <span>Download</span>
              </a>
            ` : `<span style="color:var(--accent-rose); font-size: 0.76rem;">${escapeHtml(item.error)}</span>`}
          </td>
        </tr>
      `;
    }).join("");
  }
});

