const statusEl = document.getElementById("status");
const allowBtn = document.getElementById("allow-btn");

async function requestMic() {
  allowBtn.disabled = true;
  statusEl.className = "status";
  statusEl.textContent = "Waiting for Chrome microphone prompt…";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    let permState = "granted";
    try {
      if (navigator.permissions?.query) {
        permState = (await navigator.permissions.query({ name: "microphone" })).state;
      }
    } catch {}
    if (permState !== "granted") {
      statusEl.className = "status err";
      statusEl.textContent = "You chose “Allow this time”. Click Try again and pick “Allow while visiting” so Chrome never asks again.";
      allowBtn.disabled = false;
      allowBtn.textContent = "Try again";
      return;
    }
    statusEl.className = "status ok";
    statusEl.textContent = "Microphone saved permanently for all stores and the Side Panel!";
    allowBtn.textContent = "Done";
    if (chrome?.storage?.local) {
      await chrome.storage.local.set({ micGrantedAt: Date.now() });
    }
    setTimeout(() => {
      window.close();
    }, 1200);
  } catch (err) {
    statusEl.className = "status err";
    const msg = err?.name === "NotAllowedError"
      ? "Permission blocked. Click the lock/camera icon in Chrome’s address bar to allow Microphone, then click below."
      : `Could not access microphone: ${err?.message || err}`;
    statusEl.textContent = msg;
    allowBtn.disabled = false;
    allowBtn.textContent = "Try again";
  }
}

allowBtn.addEventListener("click", requestMic);
requestMic();

