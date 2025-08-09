
// app.js - Pink-themed Neurolens prototype
const videoElem = document.getElementById('video');
const canvas = document.getElementById('overlay');
const ctx = canvas.getContext('2d');

const stressEl = document.getElementById('stressVal');
const loadEl = document.getElementById('loadVal');
const blinkRateEl = document.getElementById('blinkRate');
const perclosEl = document.getElementById('perclos');
const earEl = document.getElementById('earVal');
const calBtn = document.getElementById('startCal');
const calStatus = document.getElementById('calStatus');
const logEl = document.getElementById('log');

let baseline = null;
let calibrated = false;

const EAR_CLOSE_THRESH = 0.21;
const EMA_ALPHA = 0.15;
const WINDOW_SEC = 60;
const FPS = 25;

const LEFT_EYE = [33,160,158,133,153,144];
const RIGHT_EYE = [362,385,387,263,373,380];

function now(){ return performance.now() / 1000; }
function dist(a,b){ const dx=(a.x-b.x), dy=(a.y-b.y); return Math.hypot(dx,dy); }
function ema(old, value, alpha=EMA_ALPHA){ return old === null ? value : (alpha*value + (1-alpha)*old); }
function pruneOld(arr, windowSec=WINDOW_SEC){
  const cutoff = now() - windowSec;
  while(arr.length && arr[0] < cutoff) arr.shift();
}

let smoothedEAR = null;
const blinkTimestamps = [];
const closedFrames = [];
let prevBothEyesClosed = false;

// camera + MediaPipe
const faceMesh = new FaceMesh.FaceMesh({locateFile: (f)=>`https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${f}`});
faceMesh.setOptions({maxNumFaces:1, refineLandmarks:true, minDetectionConfidence:0.5, minTrackingConfidence:0.5});
faceMesh.onResults(onResults);

const camera = new Camera.Camera(videoElem, {onFrame: async ()=>{ await faceMesh.send({image: videoElem}); }, width:640, height:480});
camera.start().then(()=> log('Camera started')).catch(e=>{ alert('Camera error: '+e); log('Camera error: '+e); });

function log(s){
  const ts = new Date().toLocaleTimeString();
  logEl.innerText = `[${ts}] ` + s + '\n' + logEl.innerText;
}

calBtn.addEventListener('click', ()=> {
  calStatus.textContent = 'Calibrating (30s) — relax';
  baseline = { earSamples: [], t0: now() };
  calibrated = false;
  setTimeout(()=> {
    const meanEAR = baseline.earSamples.length ? baseline.earSamples.reduce((a,b)=>a+b,0)/baseline.earSamples.length : EAR_CLOSE_THRESH;
    baseline.meanEAR = meanEAR;
    baseline.earCloseThresh = Math.max(0.12, meanEAR * 0.75);
    calStatus.textContent = 'Calibrated';
    calibrated = true;
    log('Calibration done. Mean EAR=' + meanEAR.toFixed(3) + ', thresh=' + baseline.earCloseThresh.toFixed(3));
  }, 30000);
});

function eyeAspectRatio(landmarks, idxs){
  const p1 = landmarks[idxs[0]];
  const p2 = landmarks[idxs[1]];
  const p3 = landmarks[idxs[2]];
  const p4 = landmarks[idxs[3]];
  const p5 = landmarks[idxs[4]];
  const p6 = landmarks[idxs[5]];
  const A = dist(p2,p6);
  const B = dist(p3,p5);
  const C = dist(p1,p4) || 1;
  return (A + B) / (2.0 * C);
}

function onResults(results){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
  if (!results.multiFaceLandmarks || !results.multiFaceLandmarks.length) return;
  const landmarks = results.multiFaceLandmarks[0];
  drawFaceLandmarks(landmarks);

  const leftEAR = eyeAspectRatio(landmarks, LEFT_EYE);
  const rightEAR = eyeAspectRatio(landmarks, RIGHT_EYE);
  const bothEAR = (leftEAR + rightEAR) / 2.0;
  smoothedEAR = ema(smoothedEAR, bothEAR);

  if (baseline && !calibrated) baseline.earSamples.push(smoothedEAR);

  const thresh = (calibrated && baseline.earCloseThresh) ? baseline.earCloseThresh : EAR_CLOSE_THRESH;
  const eyesClosed = smoothedEAR < thresh;
  const t = now();

  if (eyesClosed){
    closedFrames.push(t);
    prevBothEyesClosed = true;
  } else {
    if (prevBothEyesClosed){
      const lastClosed = closedFrames.length ? closedFrames[closedFrames.length-1] : t;
      const duration = t - lastClosed;
      if (duration > 0.03 && duration < 0.6) blinkTimestamps.push(t);
    }
    prevBothEyesClosed = false;
  }

  pruneOld(blinkTimestamps);
  pruneOld(closedFrames);

  const blinksPerMin = blinkTimestamps.length * (60.0 / WINDOW_SEC);
  const closedSeconds = closedFrames.length / Math.max(1, FPS);
  const perclos = Math.min(1, closedSeconds / WINDOW_SEC);

  // rough brow proxy (using forehead/nose)
  const nose = landmarks[1];
  const browY = (landmarks[10].y + (landmarks[55]?.y || landmarks[10].y)) / 1;
  const faceTop = landmarks[10];
  const faceBottom = landmarks[152];
  const faceHeight = dist(faceTop, faceBottom) || 1;
  const browDisp = Math.abs(nose.y - browY) * faceHeight;

  // mouth aspect ratio
  const mouthTop = landmarks[13];
  const mouthBottom = landmarks[14];
  const mouthLeft = landmarks[61];
  const mouthRight = landmarks[291];
  const mouthVertical = dist(mouthTop, mouthBottom);
  const mouthHorizontal = dist(mouthLeft, mouthRight) || 1;
  const mar = mouthVertical / mouthHorizontal;

  const smoothBrow = ema(window._smoothBrow || null, browDisp);
  window._smoothBrow = smoothBrow;
  const smoothMAR = ema(window._smoothMAR || null, mar);
  window._smoothMAR = smoothMAR;

  // normalization heuristics
  const normPER = perclos;
  const normBlink = Math.min(1, blinksPerMin / 40);
  const normBrow = Math.min(1, smoothBrow * 6);
  const normLip = Math.min(1, (0.15 - smoothMAR) * 12);

  const stressScore = Math.round(100 * (0.4*normPER + 0.25*normBlink + 0.2*normBrow + 0.15*normLip));
  const cognitiveLoadScore = Math.round(100 * (0.5*normPER + 0.3*normBlink + 0.2*normBrow));

  stressEl.textContent = stressScore;
  loadEl.textContent = cognitiveLoadScore;
  blinkRateEl.textContent = blinksPerMin.toFixed(1);
  perclosEl.textContent = (normPER*100).toFixed(1) + '%';
  earEl.textContent = smoothedEAR.toFixed(3);

  // small overlay
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(8,8,220,84);
  ctx.fillStyle = '#fff';
  ctx.font = '14px Arial';
  ctx.fillText(`Stress: ${stressScore}%`, 14, 28);
  ctx.fillText(`Cognitive: ${cognitiveLoadScore}%`, 14, 48);
  ctx.fillText(`Blink/min: ${blinksPerMin.toFixed(1)}`, 14, 68);
}

function drawFaceLandmarks(landmarks){
  ctx.fillStyle = 'rgba(255,105,180,0.9)';
  for (let i=0;i<landmarks.length;i++){
    const x = landmarks[i].x * canvas.width;
    const y = landmarks[i].y * canvas.height;
    ctx.beginPath();
    ctx.arc(x,y,1.1,0,Math.PI*2);
    ctx.fill();
  }
}
