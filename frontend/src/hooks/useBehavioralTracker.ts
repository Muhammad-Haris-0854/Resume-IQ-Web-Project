import { FaceLandmarker, FilesetResolver, type FaceLandmarkerResult } from "@mediapipe/tasks-vision";
import { useCallback, useEffect, useRef, useState } from "react";

const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const FACE_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export type CameraState = "idle" | "initializing" | "active" | "denied" | "unavailable" | "error";
export type ModelState = "idle" | "loading" | "ready" | "error";

export interface LiveBehavioralMetrics {
  eyeContactPct: number;
  eyeContactLabel: string;
  eyeContactTone: "success" | "warning" | "danger" | "neutral";
  postureStatus: string;
  postureScore: number;
  engagementLabel: string;
  engagementScore: number;
  faceDetected: boolean;
}

const DEFAULT_METRICS: LiveBehavioralMetrics = {
  eyeContactPct: 0,
  eyeContactLabel: "Camera standby",
  eyeContactTone: "neutral",
  postureStatus: "Standby",
  postureScore: 100,
  engagementLabel: "Standby",
  engagementScore: 80,
  faceDetected: false,
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getBlendshapeScore(result: FaceLandmarkerResult, name: string): number {
  const categories = result.faceBlendshapes?.[0]?.categories;
  if (!categories) return 0;
  const hit = categories.find((c) => c.categoryName === name);
  return hit ? hit.score : 0;
}

export function useBehavioralTracker() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSampleTimeRef = useRef<number>(0);
  const activeRef = useRef<boolean>(false);

  // Rolling history for fidgeting & smoothing
  const noseTrailRef = useRef<Array<{ x: number; y: number }>>([]);
  const emaEyeRef = useRef<number>(85);
  const emaPostureRef = useRef<number>(92);
  const emaEngageRef = useRef<number>(80);

  // Per-answer accumulators
  const answerAccRef = useRef({
    totalFrames: 0,
    goodEyeFrames: 0,
    postureSum: 0,
    engageSum: 0,
    tiltFrames: 0,
    slouchFrames: 0,
    fidgetFrames: 0,
  });

  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [modelState, setModelState] = useState<ModelState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<LiveBehavioralMetrics>(DEFAULT_METRICS);

  const resetAnswerMetrics = useCallback(() => {
    answerAccRef.current = {
      totalFrames: 0,
      goodEyeFrames: 0,
      postureSum: 0,
      engageSum: 0,
      tiltFrames: 0,
      slouchFrames: 0,
      fidgetFrames: 0,
    };
  }, []);

  const getAnswerSummary = useCallback(() => {
    const acc = answerAccRef.current;
    if (cameraState !== "active" || acc.totalFrames === 0) {
      return {
        eye_contact_pct: 0,
        posture_status: cameraState === "active" ? "Face Not Visible" : "Camera Off",
        posture_score: 0,
        engagement_label: cameraState === "active" ? "No Face" : "Audio/Text Mode",
        engagement_score: 0,
        camera_active: false,
      };
    }

    const eyePct = Math.round((acc.goodEyeFrames / acc.totalFrames) * 100);
    const postureScore = Math.round(acc.postureSum / acc.totalFrames);
    const engageScore = Math.round(acc.engageSum / acc.totalFrames);

    let postureStatus = "Stable";
    if (acc.fidgetFrames / acc.totalFrames > 0.35) {
      postureStatus = "Frequent Movement / Fidgeting";
    } else if (acc.tiltFrames / acc.totalFrames > 0.35) {
      postureStatus = "Excessive Head Tilting";
    } else if (acc.slouchFrames / acc.totalFrames > 0.35) {
      postureStatus = "Slouching / Off-Center";
    }

    let engagementLabel = "Attentive";
    if (engageScore >= 75) engagementLabel = "Confident & Engaged";
    else if (engageScore < 55) engagementLabel = "Tense / Low Energy";

    return {
      eye_contact_pct: clamp(eyePct, 0, 100),
      posture_status: postureStatus,
      posture_score: clamp(postureScore, 0, 100),
      engagement_label: engagementLabel,
      engagement_score: clamp(engageScore, 0, 100),
      camera_active: true,
    };
  }, [cameraState]);

  const loadLandmarker = useCallback(async () => {
    if (landmarkerRef.current) {
      setModelState("ready");
      return landmarkerRef.current;
    }
    setModelState("loading");
    try {
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      let instance: FaceLandmarker;
      try {
        instance = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_LANDMARKER_MODEL_URL, delegate: "GPU" },
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          runningMode: "VIDEO",
          numFaces: 1,
        });
      } catch {
        // Fallback to CPU delegate on devices without WebGL2/GPU support
        instance = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_LANDMARKER_MODEL_URL, delegate: "CPU" },
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          runningMode: "VIDEO",
          numFaces: 1,
        });
      }
      landmarkerRef.current = instance;
      setModelState("ready");
      return instance;
    } catch (err) {
      setModelState("error");
      setErrorMessage(
        err instanceof Error
          ? `Vision model failed to load (${err.message}). Voice & text interview still work.`
          : "Could not load client-side MediaPipe model.",
      );
      return null;
    }
  }, []);

  const processFrame = useCallback((result: FaceLandmarkerResult) => {
    const landmarks = result.faceLandmarks?.[0];
    if (!landmarks || landmarks.length < 468) {
      setLiveMetrics((prev) => ({
        ...prev,
        faceDetected: false,
        eyeContactLabel: "Face not detected",
        eyeContactTone: "danger",
        postureStatus: "Step into frame",
        engagementLabel: "No face in view",
      }));
      return;
    }

    const nose = landmarks[1];
    const leftEyeOuter = landmarks[33];
    const rightEyeOuter = landmarks[263];
    const leftCheek = landmarks[234];
    const rightCheek = landmarks[454];
    const forehead = landmarks[10];
    const chin = landmarks[152];

    // 1. Head orientation (yaw & pitch)
    const faceWidth = Math.max(0.05, Math.abs(rightCheek.x - leftCheek.x));
    const midCheekX = (leftCheek.x + rightCheek.x) / 2;
    const yawRatio = Math.abs(nose.x - midCheekX) / faceWidth; // ~0 when facing straight

    const faceHeight = Math.max(0.05, Math.abs(chin.y - forehead.y));
    const midFaceY = (forehead.y + chin.y) / 2;
    const pitchOffset = (nose.y - midFaceY) / faceHeight; // ~0.04-0.12 when level

    // Eye gaze deviation from blendshapes
    const lookAway = Math.max(
      getBlendshapeScore(result, "eyeLookOutLeft"),
      getBlendshapeScore(result, "eyeLookOutRight"),
      getBlendshapeScore(result, "eyeLookInLeft"),
      getBlendshapeScore(result, "eyeLookInRight"),
      getBlendshapeScore(result, "eyeLookUpLeft"),
      getBlendshapeScore(result, "eyeLookUpRight"),
      getBlendshapeScore(result, "eyeLookDownLeft"),
      getBlendshapeScore(result, "eyeLookDownRight"),
    );

    const headAligned = yawRatio < 0.16 && pitchOffset > -0.15 && pitchOffset < 0.24;
    const gazeAligned = lookAway < 0.42;
    const isGoodEyeContact = headAligned && gazeAligned;

    const frameEyeScore = clamp(
      100 - yawRatio * 220 - Math.max(0, lookAway - 0.18) * 140 - (headAligned ? 0 : 25),
      0,
      100,
    );
    emaEyeRef.current = emaEyeRef.current * 0.78 + frameEyeScore * 0.22;

    // 2. Posture & Stability (roll angle, framing, jitter)
    const rollDeg = Math.abs(
      (Math.atan2(rightEyeOuter.y - leftEyeOuter.y, rightEyeOuter.x - leftEyeOuter.x) * 180) / Math.PI,
    );
    const excessiveTilt = rollDeg > 13;
    const slouchOrOffFrame = nose.y > 0.75 || nose.y < 0.18 || nose.x < 0.22 || nose.x > 0.78;

    const trail = noseTrailRef.current;
    trail.push({ x: nose.x, y: nose.y });
    if (trail.length > 12) trail.shift();

    let avgJitter = 0;
    if (trail.length >= 4) {
      for (let i = 1; i < trail.length; i++) {
        const dx = trail[i].x - trail[i - 1].x;
        const dy = trail[i].y - trail[i - 1].y;
        avgJitter += Math.hypot(dx, dy);
      }
      avgJitter /= trail.length - 1;
    }
    const fidgeting = avgJitter > 0.022;

    let framePostureScore = 96;
    if (excessiveTilt) framePostureScore -= 26;
    if (slouchOrOffFrame) framePostureScore -= 24;
    if (fidgeting) framePostureScore -= 28;
    framePostureScore = clamp(framePostureScore, 15, 100);
    emaPostureRef.current = emaPostureRef.current * 0.8 + framePostureScore * 0.2;

    let postureStatus = "Stable";
    if (fidgeting) postureStatus = "Nervous Fidgeting";
    else if (excessiveTilt) postureStatus = "Head Tilted";
    else if (slouchOrOffFrame) postureStatus = "Adjust Framing";

    // 3. Facial Engagement via Blendshapes
    const smile = (getBlendshapeScore(result, "mouthSmileLeft") + getBlendshapeScore(result, "mouthSmileRight")) / 2;
    const browUp =
      (getBlendshapeScore(result, "browInnerUp") +
        getBlendshapeScore(result, "browOuterUpLeft") +
        getBlendshapeScore(result, "browOuterUpRight")) /
      3;
    const browDown =
      (getBlendshapeScore(result, "browDownLeft") + getBlendshapeScore(result, "browDownRight")) / 2;
    const mouthPress =
      (getBlendshapeScore(result, "mouthPressLeft") + getBlendshapeScore(result, "mouthPressRight")) / 2;
    const jawOpen = getBlendshapeScore(result, "jawOpen");

    const frameEngage = clamp(
      70 + smile * 38 + browUp * 25 + Math.min(0.25, jawOpen) * 28 - browDown * 30 - mouthPress * 22,
      20,
      100,
    );
    emaEngageRef.current = emaEngageRef.current * 0.82 + frameEngage * 0.18;

    let engagementLabel = "Attentive";
    if (emaEngageRef.current >= 76) engagementLabel = "Confident & Engaged";
    else if (emaEngageRef.current < 56) engagementLabel = "Tense / Low Energy";

    // Accumulate per-answer stats
    const acc = answerAccRef.current;
    acc.totalFrames += 1;
    if (isGoodEyeContact) acc.goodEyeFrames += 1;
    acc.postureSum += framePostureScore;
    acc.engageSum += frameEngage;
    if (excessiveTilt) acc.tiltFrames += 1;
    if (slouchOrOffFrame) acc.slouchFrames += 1;
    if (fidgeting) acc.fidgetFrames += 1;

    const eyePctRounded = Math.round(emaEyeRef.current);
    let eyeContactLabel = "Good Eye Contact";
    let eyeContactTone: LiveBehavioralMetrics["eyeContactTone"] = "success";
    if (eyePctRounded < 55) {
      eyeContactLabel = "Look at Camera";
      eyeContactTone = "danger";
    } else if (eyePctRounded < 74) {
      eyeContactLabel = "Center Your Gaze";
      eyeContactTone = "warning";
    }

    setLiveMetrics({
      eyeContactPct: eyePctRounded,
      eyeContactLabel,
      eyeContactTone,
      postureStatus,
      postureScore: Math.round(emaPostureRef.current),
      engagementLabel,
      engagementScore: Math.round(emaEngageRef.current),
      faceDetected: true,
    });
  }, []);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState("idle");
    setLiveMetrics(DEFAULT_METRICS);
  }, []);

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("unavailable");
      setErrorMessage("Webcam API is unavailable in this browser. You can still practice with voice or text.");
      return;
    }
    setErrorMessage(null);
    setCameraState("initializing");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setCameraState("active");
      activeRef.current = true;

      const landmarker = await loadLandmarker();
      if (!landmarker) return;

      const tick = (now: number) => {
        if (!activeRef.current) return;
        const video = videoRef.current;
        if (video && video.readyState >= 2 && now - lastSampleTimeRef.current >= 100) {
          lastSampleTimeRef.current = now;
          try {
            const result = landmarker.detectForVideo(video, now);
            processFrame(result);
          } catch {
            // Skip occasional transient frame decode glitches
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraState("denied");
        setErrorMessage("Camera permission denied. Allow camera access for live body language tracking, or continue in audio/text mode.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraState("unavailable");
        setErrorMessage("No webcam detected on this device. You can continue using microphone or text input.");
      } else {
        setCameraState("error");
        setErrorMessage("Could not start webcam. You can continue with microphone or text input.");
      }
    }
  }, [loadLandmarker, processFrame]);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // ignore
        }
        landmarkerRef.current = null;
      }
    };
  }, []);

  return {
    videoRef,
    cameraState,
    modelState,
    errorMessage,
    liveMetrics,
    startCamera,
    stopCamera,
    resetAnswerMetrics,
    getAnswerSummary,
  };
}
