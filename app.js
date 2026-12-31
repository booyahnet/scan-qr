(() => {
  const video = document.getElementById("camera-video");
  const canvas = document.getElementById("scan-canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const statusBadge = document.getElementById("status-badge");
  const statusText = document.getElementById("status-text");
  const scanBox = document.getElementById("scan-box");

  const cameraError = document.getElementById("camera-error");
  const errorMessage = document.getElementById("error-message");
  const btnRetry = document.getElementById("btn-retry");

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
  let redirectTimer = null;
  let nativeDetector = null;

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
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.14);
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
      showCameraError("Browser tidak mendukung akses kamera atau halaman tidak dibuka melalui HTTPS.");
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

  function showCameraError(message) {
    setStatus("Kamera Error", "is-error");
    errorMessage.textContent = message;
    cameraError.hidden = false;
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

    // Beri jeda ringan ~120ms agar CPU hemat baterai namun tetap responsif
    setTimeout(() => {
      if (isScanning) scheduleNextScan();
    }, 120);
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
      const width = video.videoWidth;
      const height = video.videoHeight;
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
  btnRetry.addEventListener("click", startCamera);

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
