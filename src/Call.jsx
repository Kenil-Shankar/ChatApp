import React, { useEffect, useRef, useState } from 'react';
import {
    doc,
    onSnapshot,
    updateDoc,
    addDoc,
    collection,
    getDoc
} from "firebase/firestore";
import { db } from "./firebase";
import "./Call.css";

const servers = {
    iceServers: [
        {
            urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302']
        }
    ],
    iceCandidatePoolSize: 10,
};

function Call({ callId, isCaller, user, selectedFriend, onEndCall }) {
    const [localStream, setLocalStream] = useState(null);
    const [remoteStream, setRemoteStream] = useState(null);
    const [callStatus, setCallStatus] = useState("ringing"); // ringing, connected
    const [hasAccepted, setHasAccepted] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [isCameraOff, setIsCameraOff] = useState(false);
    const [callType, setCallType] = useState("video");

    const pcRef = useRef(null);
    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);
    const localStreamRef = useRef(null);
    const candidatesUnsubscribeRef = useRef(null);

    // Get display name for friend
    const getFriendName = () => {
        return selectedFriend?.username || selectedFriend?.email?.split('@')[0] || "Friend";
    };

    // Watch status of the call document
    useEffect(() => {
        const callDocRef = doc(db, "calls", callId);
        
        // Initial configuration fetch
        getDoc(callDocRef).then((snap) => {
            if (snap.exists()) {
                const data = snap.data();
                setCallType(data.type);
                if (data.type === "voice") {
                    setIsCameraOff(true);
                }
            }
        });

        const unsubscribe = onSnapshot(callDocRef, (snapshot) => {
            if (!snapshot.exists()) {
                cleanupCall();
                onEndCall();
                return;
            }
            const data = snapshot.data();
            
            if (data.status === "ended" || data.status === "declined") {
                cleanupCall();
                onEndCall();
            }
            if (data.status === "connected" && isCaller) {
                setCallStatus("connected");
            }
        });

        return () => {
            unsubscribe();
            cleanupCall();
        };
    }, [callId, isCaller]);

    // Handle peer creation and media activation
    useEffect(() => {
        // Trigger media only if caller, or if callee has accepted
        if (!isCaller && !hasAccepted) return;

        let active = true;

        async function initMediaAndConnection() {
            try {
                const callDocRef = doc(db, "calls", callId);
                const callSnap = await getDoc(callDocRef);
                if (!callSnap.exists()) {
                    if (active) onEndCall();
                    return;
                }
                const callData = callSnap.data();
                const isVideo = callData.type === "video";

                // Request user media
                const stream = await navigator.mediaDevices.getUserMedia({
                    audio: true,
                    video: isVideo
                });

                if (!active) {
                    stream.getTracks().forEach(t => t.stop());
                    return;
                }

                setLocalStream(stream);
                localStreamRef.current = stream;
                if (localVideoRef.current) {
                    localVideoRef.current.srcObject = stream;
                }

                // Create Peer Connection
                const pc = new RTCPeerConnection(servers);
                pcRef.current = pc;

                // Add local tracks
                stream.getTracks().forEach(track => {
                    pc.addTrack(track, stream);
                });

                // Set up remote stream container
                const rStream = new MediaStream();
                setRemoteStream(rStream);
                if (remoteVideoRef.current) {
                    remoteVideoRef.current.srcObject = rStream;
                }

                pc.ontrack = (event) => {
                    event.streams[0].getTracks().forEach(track => {
                        rStream.addTrack(track);
                    });
                };

                // Emit local ICE candidates to Firestore
                pc.onicecandidate = async (event) => {
                    if (event.candidate) {
                        try {
                            await addDoc(collection(db, "calls", callId, "candidates"), {
                                candidate: event.candidate.toJSON(),
                                sender: user.email
                            });
                        } catch (e) {
                            console.error("Error writing ICE candidate:", e);
                        }
                    }
                };

                // Listen for incoming ICE candidates
                candidatesUnsubscribeRef.current = onSnapshot(
                    collection(db, "calls", callId, "candidates"),
                    (snapshot) => {
                        snapshot.docChanges().forEach(async (change) => {
                            if (change.type === 'added') {
                                const data = change.doc.data();
                                if (data.sender !== user.email && pc.remoteDescription) {
                                    try {
                                        await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
                                    } catch (e) {
                                        console.error("Failed to add remote candidate:", e);
                                    }
                                }
                            }
                        });
                    }
                );

                if (isCaller) {
                    // Create Offer
                    const offerDescription = await pc.createOffer();
                    await pc.setLocalDescription(offerDescription);

                    await updateDoc(callDocRef, {
                        offer: {
                            type: offerDescription.type,
                            sdp: offerDescription.sdp
                        }
                    });

                    // Listen to call document for Answer
                    const answerUnsubscribe = onSnapshot(callDocRef, async (snap) => {
                        if (!snap.exists()) return;
                        const data = snap.data();
                        if (data.status === "connected" && data.answer && !pc.currentRemoteDescription) {
                            const answerDescription = new RTCSessionDescription(data.answer);
                            await pc.setRemoteDescription(answerDescription);
                            setCallStatus("connected");
                        }
                    });

                    return () => answerUnsubscribe();
                } else {
                    // Callee setups Connection using offer
                    if (callData.offer) {
                        const offerDescription = new RTCSessionDescription(callData.offer);
                        await pc.setRemoteDescription(offerDescription);

                        // Create Answer
                        const answerDescription = await pc.createAnswer();
                        await pc.setLocalDescription(answerDescription);

                        await updateDoc(callDocRef, {
                            answer: {
                                type: answerDescription.type,
                                sdp: answerDescription.sdp
                            },
                            status: "connected"
                        });
                        setCallStatus("connected");
                    }
                }

                pc.onconnectionstatechange = () => {
                    if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
                        cleanupCall();
                        onEndCall();
                    }
                };

            } catch (err) {
                console.error("WebRTC Setup error:", err);
                if (active) {
                    cleanupCall();
                    onEndCall();
                }
            }
        }

        initMediaAndConnection();

        return () => {
            active = false;
        };
    }, [isCaller, hasAccepted]);

    const cleanupCall = () => {
        if (candidatesUnsubscribeRef.current) {
            candidatesUnsubscribeRef.current();
            candidatesUnsubscribeRef.current = null;
        }
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach(track => track.stop());
            localStreamRef.current = null;
        }
        if (pcRef.current) {
            pcRef.current.close();
            pcRef.current = null;
        }
        setLocalStream(null);
        setRemoteStream(null);
    };

    // Toggle Microphone
    const toggleMute = () => {
        if (localStreamRef.current) {
            const audioTrack = localStreamRef.current.getAudioTracks()[0];
            if (audioTrack) {
                audioTrack.enabled = !audioTrack.enabled;
                setIsMuted(!audioTrack.enabled);
            }
        }
    };

    // Toggle Video Camera
    const toggleCamera = () => {
        if (localStreamRef.current && callType === "video") {
            const videoTrack = localStreamRef.current.getVideoTracks()[0];
            if (videoTrack) {
                videoTrack.enabled = !videoTrack.enabled;
                setIsCameraOff(!videoTrack.enabled);
            }
        }
    };

    // Hangup/Decline Call
    const handleHangup = async () => {
        try {
            cleanupCall();
            const callDocRef = doc(db, "calls", callId);
            await updateDoc(callDocRef, {
                status: isCaller || hasAccepted ? "ended" : "declined"
            });
        } catch (e) {
            console.error("Error setting call status ended/declined:", e);
        }
        onEndCall();
    };

    // Callee accepts call
    const handleAccept = async () => {
        setHasAccepted(true);
    };

    // ringing state for Callee before acceptance
    if (!isCaller && !hasAccepted) {
        return (
            <div className="call-overlay">
                <div className="call-ringing-wrapper">
                    <div className="call-avatar-container">
                        <div className="call-avatar-glow"></div>
                        <div className="call-ringing-ring"></div>
                        <div className="call-ringing-ring"></div>
                        <div className="call-ringing-ring"></div>
                        <div className="call-avatar-circle">
                            {getFriendName().charAt(0).toUpperCase()}
                        </div>
                    </div>
                    <div className="call-info-text">
                        <h2>{getFriendName()}</h2>
                        <p>Incoming {callType} call...</p>
                    </div>
                </div>
                <div className="call-controls-bar">
                    <button className="call-action-btn decline-btn" onClick={handleHangup} title="Decline">
                        📞
                    </button>
                    <button className="call-action-btn accept-btn" onClick={handleAccept} title="Accept">
                        📞
                    </button>
                </div>
            </div>
        );
    }

    // Calling ringing state for Caller
    if (callStatus === "ringing") {
        return (
            <div className="call-overlay">
                <div className="call-ringing-wrapper">
                    <div className="call-avatar-container">
                        <div className="call-avatar-glow"></div>
                        <div className="call-ringing-ring"></div>
                        <div className="call-ringing-ring"></div>
                        <div className="call-ringing-ring"></div>
                        <div className="call-avatar-circle">
                            {getFriendName().charAt(0).toUpperCase()}
                        </div>
                    </div>
                    <div className="call-info-text">
                        <h2>{getFriendName()}</h2>
                        <p>Ringing...</p>
                    </div>
                </div>
                <div className="call-controls-bar">
                    <button className="call-action-btn decline-btn" onClick={handleHangup} title="Cancel">
                        📞
                    </button>
                </div>
            </div>
        );
    }

    // Connected state
    return (
        <div className="call-overlay">
            <div className="call-active-viewport">
                {callType === "video" ? (
                    <>
                        {/* Remote Stream Video */}
                        {remoteStream && (
                            <video
                                ref={remoteVideoRef}
                                className="remote-video-feed"
                                autoPlay
                                playsInline
                            />
                        )}
                        
                        {/* Local Stream Video in PIP mode */}
                        {localStream && !isCameraOff && (
                            <video
                                ref={localVideoRef}
                                className="local-video-feed"
                                autoPlay
                                playsInline
                                muted
                            />
                        )}

                        {isCameraOff && (
                            <div className="call-voice-active-wrapper">
                                <div className="call-avatar-circle">
                                    {getFriendName().charAt(0).toUpperCase()}
                                </div>
                                <div className="call-voice-wave-container">
                                    <div className="voice-wave-bar"></div>
                                    <div className="voice-wave-bar"></div>
                                    <div className="voice-wave-bar"></div>
                                    <div className="voice-wave-bar"></div>
                                    <div className="voice-wave-bar"></div>
                                </div>
                            </div>
                        )}
                    </>
                ) : (
                    /* Audio/Voice call design */
                    <div className="call-voice-active-wrapper">
                        <div className="call-avatar-circle">
                            {getFriendName().charAt(0).toUpperCase()}
                        </div>
                        <div className="call-voice-wave-container">
                            <div className="voice-wave-bar"></div>
                            <div className="voice-wave-bar"></div>
                            <div className="voice-wave-bar"></div>
                            <div className="voice-wave-bar"></div>
                            <div className="voice-wave-bar"></div>
                        </div>
                        {remoteStream && <audio ref={remoteVideoRef} autoPlay />}
                        {localStream && <audio ref={localVideoRef} muted />}
                    </div>
                )}
            </div>

            <div className="call-controls-bar">
                {/* Microphone Mute Button */}
                <button
                    className={`call-action-btn ${isMuted ? 'active-off' : ''}`}
                    onClick={toggleMute}
                    title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                >
                    {isMuted ? '🎙️' : '🎤'}
                </button>

                {/* Camera Toggle Button (video calls only) */}
                {callType === "video" && (
                    <button
                        className={`call-action-btn ${isCameraOff ? 'active-off' : ''}`}
                        onClick={toggleCamera}
                        title={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                    >
                        {isCameraOff ? '📷' : '📹'}
                    </button>
                )}

                {/* Hang Up Button */}
                <button className="call-action-btn decline-btn" onClick={handleHangup} title="End call">
                    📞
                </button>
            </div>
        </div>
    );
}

export default Call;
