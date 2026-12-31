(() => {
  const video = document.getElementById("camera-video");
  const canvas = document.getElementById("scan-canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const statusBadge = document.getElementById("status-badge");
  const statusText = document.getElementById("status-text");
  const scanBox = document.getElementById("scan-box");

  const cameraError = document.getElementById("camera-error");
  const errorMessage = document.getElementById("error-message");
  const btnOpenBrowser = document.getElementById("btn-open-browser");
  const manualUrlInput = document.getElementById("manual-url-input");
  const browserHint = document.getElementById("browser-hint");

  const resultModal = document.getElementById("result-modal");
  const resultValue = document.getElementById("result-value");
  const resultSub = document.getElementById("result-sub");
  const btnOpenUrl = document.getElementById("btn-open-url");
  const btnCopy = document.getElementById("btn-copy");
  const btnRescan = document.getElementById("btn-rescan");

  const btnSwitchCam = document.getElementById("btn-switch-cam");
  const btnTorch = document.getElementById("btn-torch");
  const fileInput = document.getElementById("file-input");
  const btnBack = document.getElementById("btn-back");

  let currentStream = null;
  let facingMode = "environment";
  let torchOn = false;
  let isScanning = false;
  let scanTimer = null;
  let scanDelayTimer = null;
  let redirectTimer = null;
  let nativeDetector = null;
  const MAX_SCAN_DIMENSION = 480;

  if ("BarcodeDetector" in window) {
    try {
      nativeDetector = new window.BarcodeDetector({ formats: ["qr_code"] });
    } catch {
      nativeDetector = null;
    }
  }

  function setStatus(text, state = "") {
    statusText.textContent = text;
    statusBadge.classList.remove("is-ready", "is-error");
    if (state) statusBadge.classList.add(state);
  }

  function playBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1046.5, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        audioCtx.currentTime + 0.14,
      );
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.15);
    } catch {
      // Abaikan jika audio diblokir browser
    }
  }

  function isHttpUrl(value) {
    return /^https?:\/\/\S+/i.test(value.trim());
  }

  function stopCamera() {
    isScanning = false;
    if (scanTimer) {
      cancelAnimationFrame(scanTimer);
      scanTimer = null;
    }
    if (scanDelayTimer) {
      clearTimeout(scanDelayTimer);
      scanDelayTimer = null;
    }
    if (currentStream) {
      currentStream.getTracks().forEach((track) => track.stop());
      currentStream = null;
    }
    torchOn = false;
    btnTorch.classList.remove("is-active");
    btnTorch.disabled = true;
  }

  async function startCamera() {
    stopCamera();
    cameraError.hidden = true;
    resultModal.hidden = true;
    scanBox.classList.remove("is-detected");
    setStatus("Memulai kamera...");

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCameraError(
        "Browser tidak mendukung akses kamera atau halaman tidak dibuka melalui HTTPS.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      currentStream = stream;
      video.srcObject = stream;
      await video.play();

      // Cek dukungan senter (torch)
      const [track] = stream.getVideoTracks();
      if (track && typeof track.getCapabilities === "function") {
        const caps = track.getCapabilities();
        if (caps && caps.torch) {
          btnTorch.disabled = false;
        }
      }

      isScanning = true;
      setStatus("Siap Scan", "is-ready");
      scheduleNextScan();
    } catch (err) {
      const msg =
        err && err.name === "NotAllowedError"
          ? "Izin kamera ditolak. Aktifkan izin kamera pada pengaturan browser lalu coba lagi."
          : "Kamera tidak ditemukan atau sedang digunakan aplikasi lain.";
      showCameraError(msg);
    }
  }

  function isIOSDevice() {
    return (
      /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    );
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Lanjut ke fallback execCommand
      }
    }
    try {
      manualUrlInput.value = text;
      manualUrlInput.hidden = false;
      manualUrlInput.focus();
      manualUrlInput.select();
      manualUrlInput.setSelectionRange(0, text.length);
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }

  function showCameraError(message) {
    setStatus("Kamera Error", "is-error");
    errorMessage.textContent = message;

    if (isIOSDevice()) {
      btnOpenBrowser.textContent = "Salin Link untuk Safari";
      manualUrlInput.value = window.location.href;
      manualUrlInput.hidden = false;
      browserHint.textContent =
        "Captive portal iPhone/iPad memblokir kamera & buka Safari otomatis. Salin link di atas, ketuk Batal → Gunakan Tanpa Internet, lalu buka di Safari.";
      browserHint.hidden = false;
    } else {
      btnOpenBrowser.textContent = "Buka di Browser";
      manualUrlInput.hidden = true;
      browserHint.hidden = true;
    }

    cameraError.hidden = false;
  }

  async function openInExternalBrowser() {
    const currentUrl = window.location.href;
    const isAndroid = /Android/i.test(navigator.userAgent);

    if (isIOSDevice()) {
      const copied = await copyText(currentUrl);
      btnOpenBrowser.textContent = copied ? "Link Tersalin!" : "Pilih & Salin Link";
      setTimeout(() => {
        btnOpenBrowser.textContent = "Salin Link untuk Safari";
      }, 2000);
      return;
    }

    if (isAndroid) {
      const scheme = window.location.protocol.replace(":", "") || "https";
      const fallback = encodeURIComponent(currentUrl);
      const intentUrl = `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=${scheme};action=android.intent.action.VIEW;S.browser_fallback_url=${fallback};end`;
      window.location.href = intentUrl;
    } else {
      window.open(currentUrl, "_blank", "noopener");
    }

    await copyText(currentUrl);
    browserHint.textContent =
      "Jika tidak terbuka otomatis, tempel link yang sudah disalin ke Chrome / Safari.";
    browserHint.hidden = false;
  }

  function scheduleNextScan() {
    if (!isScanning) return;
    scanTimer = requestAnimationFrame(scanFrame);
  }

  async function scanFrame() {
    if (!isScanning) return;

    if (video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0) {
      const decoded = await decodeFromVideo();
      if (decoded) {
        handleDecoded(decoded);
        return;
      }
    }

    // Beri jeda ringan agar CPU tetap lega dan animasi selalu mulus
    const delay = nativeDetector ? 120 : 180;
    scanDelayTimer = setTimeout(() => {
      if (isScanning) scheduleNextScan();
    }, delay);
  }

  async function decodeFromVideo() {
    if (nativeDetector) {
      try {
        const barcodes = await nativeDetector.detect(video);
        if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
          return barcodes[0].rawValue;
        }
      } catch {
        // Fallback ke jsQR jika native detector gagal
      }
    }

    if (typeof window.jsQR === "function") {
      // Perkecil resolusi canvas agar jsQR jauh lebih ringan dan tidak membuat UI lag
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const scale = Math.min(1, MAX_SCAN_DIMENSION / Math.max(vw, vh));
      const width = Math.max(1, Math.round(vw * scale));
      const height = Math.max(1, Math.round(vh * scale));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.drawImage(video, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      const code = window.jsQR(imageData.data, width, height, {
        inversionAttempts: "dontInvert",
      });
      if (code && code.data) {
        return code.data;
      }
    }

    return null;
  }

  function handleDecoded(rawText) {
    const text = rawText.trim();
    isScanning = false;
    scanBox.classList.add("is-detected");
    playBeep();
    setStatus("QR Terdeteksi", "is-ready");

    resultValue.textContent = text;
    resultModal.hidden = false;

    if (isHttpUrl(text)) {
      resultSub.textContent = "Mengalihkan otomatis ke halaman login...";
      btnOpenUrl.hidden = false;
      btnCopy.hidden = true;
      btnOpenUrl.onclick = () => {
        window.location.href = text;
      };

      clearTimeout(redirectTimer);
      redirectTimer = setTimeout(() => {
        window.location.href = text;
      }, 650);
    } else {
      resultSub.textContent = "Kode voucher terdeteksi (bukan tautan URL).";
      btnOpenUrl.hidden = true;
      btnCopy.hidden = false;
      btnCopy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(text);
          btnCopy.textContent = "Tersalin!";
          setTimeout(() => {
            btnCopy.textContent = "Salin";
          }, 1500);
        } catch {
          // Abaikan jika clipboard diblokir
        }
      };
    }
  }

  async function scanImageFile(file) {
    if (!file) return;
    setStatus("Memindai gambar...");

    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = async () => {
      try {
        let decoded = null;
        if (nativeDetector) {
          try {
            const barcodes = await nativeDetector.detect(img);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              decoded = barcodes[0].rawValue;
            }
          } catch {
            // lanjut ke jsQR
          }
        }

        if (!decoded && typeof window.jsQR === "function") {
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = window.jsQR(imageData.data, canvas.width, canvas.height);
          if (code && code.data) {
            decoded = code.data;
          }
        }

        if (decoded) {
          handleDecoded(decoded);
        } else {
          setStatus("QR tidak ditemukan", "is-error");
          setTimeout(() => setStatus("Siap Scan", "is-ready"), 1800);
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus("Gagal membaca gambar", "is-error");
    };

    img.src = url;
  }

  // Event Listeners
  btnOpenBrowser.addEventListener("click", openInExternalBrowser);

  btnRescan.addEventListener("click", () => {
    clearTimeout(redirectTimer);
    resultModal.hidden = true;
    scanBox.classList.remove("is-detected");
    isScanning = true;
    setStatus("Siap Scan", "is-ready");
    scheduleNextScan();
  });

  btnSwitchCam.addEventListener("click", () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    startCamera();
  });

  btnTorch.addEventListener("click", async () => {
    if (!currentStream) return;
    const [track] = currentStream.getVideoTracks();
    if (!track) return;
    try {
      torchOn = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: torchOn }] });
      btnTorch.classList.toggle("is-active", torchOn);
    } catch {
      torchOn = false;
      btnTorch.classList.remove("is-active");
    }
  });

  fileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) scanImageFile(file);
    fileInput.value = "";
  });

  btnBack.addEventListener("click", () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.href = "/";
    }
  });

  // Otomatis mulai scan saat halaman dibuka
  window.addEventListener("DOMContentLoaded", startCamera);
})();
