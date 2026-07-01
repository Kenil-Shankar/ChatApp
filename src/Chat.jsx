import axios from "axios";
import { useEffect, useMemo, useRef, useState } from "react";

import {
    addDoc,
    arrayRemove,
    arrayUnion,
    collection,
    deleteDoc,
    doc,
    getDocs,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    updateDoc,
    where,
    writeBatch
} from "firebase/firestore";

import { signOut } from "firebase/auth";

import { auth, db } from "./firebase";

import {
    encryptMessage,
    decryptMessage
} from "./encrypt";

import Call from "./Call";

import "./Chat.css";

function Chat({ user }) {

    const [searchEmail, setSearchEmail] =
        useState("");

    const [foundUser, setFoundUser] =
        useState(null);

    const [friends, setFriends] =
        useState([]);

    const [selectedFriend, setSelectedFriend] =
        useState(null);

    const [activeCall, setActiveCall] =
        useState(null);

    const [message, setMessage] =
        useState("");

    const [allMessages, setAllMessages] =
        useState([]);

    const [messages, setMessages] =
        useState([]);

    const [requests, setRequests] =
        useState([]);

    const [isUploading, setIsUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [pendingUpload, setPendingUpload] = useState(null);
    const [isRecording, setIsRecording] = useState(false);
    const mediaRecorderRef = useRef(null);
    const recordedChunksRef = useRef([]);

    const [activeTab, setActiveTab] =
        useState("chats");

    const [showMenu, setShowMenu] =
        useState(false);

    const [showSidebarMenu, setShowSidebarMenu] =
        useState(false);

    const [notification, setNotification] =
        useState("");

    const notificationTimer =
        useRef(null);

    const previousMessagesRef = useRef([]);

    const [confirmModal, setConfirmModal] =
        useState({
            visible: false,
            title: "",
            message: "",
            confirmText: "Yes",
            cancelText: "Cancel",
            onConfirm: null
        });

    const fileInputRef =
        useRef(null);
    const messageInputRef = useRef(null);

    const MAX_UPLOAD_SIZE_MB = 20;

    const [previewImage, setPreviewImage] = useState(null);
    const [previewImageName, setPreviewImageName] = useState("");
    const [activeMessageMenu, setActiveMessageMenu] = useState(null);
    const [selectionMode, setSelectionMode] = useState(false);
    const [selectedMessageIds, setSelectedMessageIds] = useState([]);
    const [searchFriendName, setSearchFriendName] = useState("");
    const [friendAliases, setFriendAliases] = useState({});
    const [renameModal, setRenameModal] = useState({ visible: false, friendEmail: "", newName: "" });
    const messagesEndRef = useRef(null);

    const openImagePreview = (url, name) => {
        setPreviewImage(url);
        setPreviewImageName(name || "image.jpg");
    };

    const closeImagePreview = () => {
        setPreviewImage(null);
        setPreviewImageName("");
    };

    const formatTimestamp = (timestamp) => {
        if (!timestamp) return "";
        const date = timestamp.seconds
            ? new Date(timestamp.seconds * 1000)
            : new Date(timestamp);
        return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    };

    const getDateDividerText = (timestamp) => {
        const msgDate = timestamp
            ? (timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp))
            : new Date();
        
        const today = new Date();
        const yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);

        const isSameDay = (d1, d2) => {
            return d1.getFullYear() === d2.getFullYear() &&
                   d1.getMonth() === d2.getMonth() &&
                   d1.getDate() === d2.getDate();
        };

        if (isSameDay(msgDate, today)) {
            return "Today";
        } else if (isSameDay(msgDate, yesterday)) {
            return "Yesterday";
        } else {
            return msgDate.toLocaleDateString([], {
                day: "2-digit",
                month: "2-digit",
                year: "numeric"
            });
        }
    };

    const toggleMessageSelection = (messageId) => {
        setSelectedMessageIds((prev) =>
            prev.includes(messageId)
                ? prev.filter((id) => id !== messageId)
                : [...prev, messageId]
        );
    };

    const clearSelectionMode = () => {
        setSelectionMode(false);
        setSelectedMessageIds([]);
        setActiveMessageMenu(null);
    };

    // Delete message only for current user
    const deleteMessageForMe = async (messageId) => {
        if (!messageId) return;
        const msgDoc = doc(db, "messages", messageId);
        await updateDoc(msgDoc, {
            deleted_for: arrayUnion(user.email)
        });
        setActiveMessageMenu(null);
        showNotification("Message deleted");
    };

    // Delete message for everyone
    const deleteMessageFromAll = async (messageId) => {
        if (!messageId) return;
        await deleteDoc(doc(db, "messages", messageId));
        setActiveMessageMenu(null);
        showNotification("Message deleted for everyone");
    };

    const deleteSelectedMessages = async () => {
        if (selectedMessageIds.length === 0) return;
        const batch = writeBatch(db);
        selectedMessageIds.forEach((messageId) => {
            batch.update(doc(db, "messages", messageId), {
                deleted_for: arrayUnion(user.email)
            });
        });
        await batch.commit();
        setSelectedMessageIds([]);
        setSelectionMode(false);
        showNotification("Selected messages deleted");
    };

    const downloadImage = async () => {
        if (!previewImage) return;

        try {
            const response = await fetch(previewImage);
            const blob = await response.blob();
            const downloadUrl = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = downloadUrl;
            anchor.download = previewImageName || "image.jpg";
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(downloadUrl);
        } catch (error) {
            console.error(error);
            showNotification("Unable to save image");
        }
    };

    const uploadToCloudinary =
        async (file) => {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("upload_preset", "chatapp");

            const endpoint =
                "https://api.cloudinary.com/v1_1/dxyl1tgcm/auto/upload";

            const response = await axios.post(endpoint, formData, {
                onUploadProgress: (event) => {
                    if (event.total) {
                        setUploadProgress(
                            Math.round(
                                (event.loaded * 100) /
                                event.total
                            )
                        );
                    }
                }
            });

            return response.data.secure_url;
        };

    const saveFileMessage =
        async (url, file) => {
            const chatId =
                user.email > selectedFriend.email
                    ? user.email + selectedFriend.email
                    : selectedFriend.email + user.email;

            await addDoc(collection(db, "messages"), {
                chatId,
                sender: user.email,
                receiver: selectedFriend.email,
                text: url,
                fileType: file.type,
                originalName: file.name,
                seen: false,
                createdAt: serverTimestamp()
            });
        };

    const handleFileSelect =
        async (e) => {

            const file = e.target.files?.[0];
            if (!file) return;

            if (!selectedFriend) {
                showNotification('Select a friend first');
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }

            if (file.size > MAX_UPLOAD_SIZE_MB * 1024 * 1024) {
                showNotification(`File too large. Please use files under ${MAX_UPLOAD_SIZE_MB}MB.`);
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }

            setPendingUpload({
                file,
                previewUrl:
                    URL.createObjectURL(file)
            });
            setUploadProgress(0);
            setIsUploading(true);

            try {
                const url = await uploadToCloudinary(file);
                await saveFileMessage(url, file);
                showNotification(
                    `${file.type.startsWith('image/') ? 'Image' : 'File'} sent`
                );
            } catch (err) {
                console.error(err);
                showNotification(err?.message || 'Upload failed');
            } finally {
                setIsUploading(false);
                setUploadProgress(0);
                setPendingUpload(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
            }

        };

    const startRecording = async () => {
        if (!selectedFriend) {
            showNotification('Select a friend first');
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            recordedChunksRef.current = [];
            const mr = new MediaRecorder(stream);
            mediaRecorderRef.current = mr;

            mr.ondataavailable = (e) => {
                if (e.data.size > 0)
                    recordedChunksRef.current.push(e.data);
            };

            mr.onstop = async () => {
                const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
                const file = new File([blob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });

                setPendingUpload({
                    file,
                    previewUrl:
                        URL.createObjectURL(file)
                });
                setUploadProgress(0);
                setIsUploading(true);

                try {
                    const url = await uploadToCloudinary(file);
                    await saveFileMessage(url, file);
                    showNotification('Voice note sent');
                } catch (err) {
                    console.error(err);
                    showNotification(err?.message || 'Failed to send voice note');
                } finally {
                    setIsUploading(false);
                    setUploadProgress(0);
                    setPendingUpload(null);
                }
            };

            mr.start();
            setIsRecording(true);
        } catch (err) {
            console.error(err);
            showNotification('Microphone permission denied');
        }
    };

    const stopRecording = () => { if (mediaRecorderRef.current) { mediaRecorderRef.current.stop(); mediaRecorderRef.current = null; } setIsRecording(false); };

    const startCall = async (type) => {
        if (!selectedFriend) return;
        try {
            const snapshot = await getDocs(collection(db, "users"));
            const currentUserDoc = snapshot.docs.find(d => d.id === user.uid);
            const currentUsername = currentUserDoc?.data()?.username || user.email.split('@')[0];

            const callDocRef = await addDoc(collection(db, "calls"), {
                caller: user.email,
                callerName: currentUsername,
                callee: selectedFriend.email,
                calleeName: selectedFriend.username,
                type: type,
                status: "ringing",
                createdAt: serverTimestamp()
            });

            setActiveCall({
                callId: callDocRef.id,
                isCaller: true,
                friend: selectedFriend
            });
        } catch (err) {
            console.error("Failed to start call:", err);
            showNotification("Failed to start call");
        }
    };

    const handleVoiceCall =
        () => {
            startCall("voice");
        };

    const handleVideoCall =
        () => {
            startCall("video");
        };

    const showNotification =
        (text) => {

            setNotification(text);

            if (notificationTimer.current) {
                clearTimeout(
                    notificationTimer.current
                );
            }

            notificationTimer.current =
                setTimeout(() => {
                    setNotification("");
                }, 3000);

        };

    // Request notification permission
    const requestNotificationPermission = async () => {
        if ("Notification" in window) {
            if (Notification.permission === "granted") {
                return;
            }
            if (Notification.permission !== "denied") {
                await Notification.requestPermission();
            }
        }
    };

    // Send browser notification for new message
    const sendMessageNotification = (senderName, messageText, isEncrypted = false) => {
        if ("Notification" in window && Notification.permission === "granted") {
            const title = `New message from ${senderName}`;
            // Decrypt message if it's encrypted text, show as is if it's a file
            const displayText = isEncrypted ? decryptMessage(messageText) : messageText;
            const options = {
                icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect fill='%234f46e5' width='100' height='100'/><text x='50' y='70' font-size='60' fill='white' text-anchor='middle' font-weight='bold'>💬</text></svg>",
                body: displayText.substring(0, 100),
                tag: "chat-notification",
                requireInteraction: false
            };
            new Notification(title, options);
        }
    };

    useEffect(() => {
        return () => {
            if (notificationTimer.current) {
                clearTimeout(
                    notificationTimer.current
                );
            }
        };
    }, []);

    // Request notification permission on mount
    useEffect(() => {
        requestNotificationPermission();
    }, []);

    const openConfirmModal =
        ({
            title,
            message,
            confirmText = "Yes",
            cancelText = "Cancel",
            onConfirm
        }) => {

            setConfirmModal({
                visible: true,
                title,
                message,
                confirmText,
                cancelText,
                onConfirm
            });

        };

    const closeConfirmModal =
        () => {
            setConfirmModal((prev) => ({
                ...prev,
                visible: false,
                onConfirm: null
            }));
        };

    useEffect(() => {
        return () => {
            if (pendingUpload?.previewUrl) {
                URL.revokeObjectURL(pendingUpload.previewUrl);
            }
        };
    }, [pendingUpload]);

    // LISTEN FOR INCOMING CALLS
    useEffect(() => {
        const q = query(
            collection(db, "calls"),
            where("callee", "==", user.email),
            where("status", "==", "ringing")
        );
        const unsubscribe = onSnapshot(q, (snapshot) => {
            if (snapshot.empty) return;
            if (activeCall) return;

            const docItem = snapshot.docs[0];
            const callData = docItem.data();

            const callerFriend = friends.find(f => f.email === callData.caller) || {
                email: callData.caller,
                username: callData.callerName || callData.caller.split('@')[0]
            };

            setActiveCall({
                callId: docItem.id,
                isCaller: false,
                friend: callerFriend
            });
        });
        return () => unsubscribe();
    }, [user.email, friends, activeCall]);

    // LOAD FRIENDS
    useEffect(() => {

        const unsubscribe =
            onSnapshot(
                doc(db, "users", user.uid),
                (docSnap) => {

                    if (docSnap.exists()) {

                        const data =
                            docSnap.data();

                        setFriends(
                            data.friends || []
                        );

                    }

                }
            );

        return () => unsubscribe();

    }, [user.uid]);

    // LOAD REQUESTS
    useEffect(() => {

        const q =
            query(
                collection(db, "requests")
            );

        const unsubscribe =
            onSnapshot(q, (snapshot) => {

                const data =
                    snapshot.docs
                        .map((doc) => ({
                            id: doc.id,
                            ...doc.data()
                        }))
                        .filter(
                            (req) =>
                                req.receiver ===
                                user.email &&
                                req.status ===
                                "pending"
                        );

                setRequests(data);

            });

        return () => unsubscribe();

    }, [user.email]);

    // LOAD ALL MESSAGES
    useEffect(() => {

        const q =
            query(
                collection(db, "messages"),
                orderBy("createdAt")
            );

        const unsubscribe =
            onSnapshot(q, (snapshot) => {

                const data =
                    snapshot.docs.map(
                        (doc) => ({
                            id: doc.id,
                            ...doc.data()
                        })
                    );

                // Detect new messages and send notifications
                const newMessages = data.filter(msg => 
                    !previousMessagesRef.current.find(prev => prev.id === msg.id)
                );

                newMessages.forEach(msg => {
                    // Check if message is for current user
                    if (msg.receiver === user.email && msg.sender !== user.email) {
                        // Find sender name from friends list
                        const sender = friends.find(f => f.email === msg.sender);
                        const senderName = sender?.username || msg.sender;
                        
                        // Only notify if not viewing this chat
                        if (selectedFriend?.email !== msg.sender) {
                            const messagePreview = msg.fileType ? "(File/Voice message)" : msg.text;
                            const isEncrypted = !msg.fileType; // Text messages are encrypted, files are not
                            sendMessageNotification(senderName, messagePreview, isEncrypted);
                        }
                    }
                });

                previousMessagesRef.current = data;
                setAllMessages(data);

            });

        return () => unsubscribe();

    }, [user.email, selectedFriend, friends]);

    // CURRENT CHAT
    useEffect(() => {

        if (!selectedFriend) {

            setMessages([]);

            return;
        }

        const chatId =
            user.email >
                selectedFriend.email
                ? user.email +
                selectedFriend.email
                : selectedFriend.email +
                user.email;

        const filtered =
            allMessages.filter(
                (msg) =>
                    msg.chatId === chatId &&
                    !(msg.deleted_for && msg.deleted_for.includes(user.email))
            );

        setMessages(filtered);

    }, [
        selectedFriend,
        allMessages,
        user.email
    ]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [messages]);

    // When opening a chat, ensure we scroll to the last message (safe delay for render)
    useEffect(() => {
        if (!selectedFriend) return;
        const t = setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }, 80);
        return () => clearTimeout(t);
    }, [selectedFriend]);

    // MARK SEEN
    useEffect(() => {

        if (!selectedFriend)
            return;

        const markSeen =
            async () => {

                const unread =
                    allMessages.filter(
                        (msg) =>
                            msg.sender ===
                            selectedFriend.email &&
                            msg.receiver ===
                            user.email &&
                            msg.seen === false
                    );

                if (
                    unread.length === 0
                )
                    return;

                const batch =
                    writeBatch(db);

                unread.forEach(
                    (msg) => {

                        batch.update(
                            doc(
                                db,
                                "messages",
                                msg.id
                            ),
                            {
                                seen: true
                            }
                        );

                    }
                );

                await batch.commit();

            };

        markSeen();

    }, [
        selectedFriend,
        allMessages,
        user.email
    ]);

    // SEARCH USER
    const searchUser =
        async () => {

            if (
                !searchEmail.trim()
            )
                return;

            const snapshot =
                await getDocs(
                    collection(db, "users")
                );

            const users =
                snapshot.docs.map(
                    (doc) =>
                        doc.data()
                );

            const found =
                users.find(
                    (u) =>
                        u.email &&
                        u.email
                            .toLowerCase()
                            .trim() ===
                        searchEmail
                            .toLowerCase()
                            .trim()
                );

            if (!found) {

                setFoundUser(null);

                showNotification(
                    "User not found"
                );

                return;
            }

            if (
                found.email ===
                user.email
            ) {
                setFoundUser(null);
                showNotification(
                    "You cannot add yourself"
                );
                return;
            }

            if (
                friends.some(
                    (friend) =>
                        friend.email ===
                        found.email
                )
            ) {
                setFoundUser(null);
                showNotification(
                    "This user is already your friend"
                );
                return;
            }

            // Check if there is an incoming pending request from this user
            const incomingRequestSnapshot =
                await getDocs(
                    query(
                        collection(db, "requests"),
                        where("sender", "==", found.email),
                        where("receiver", "==", user.email),
                        where("status", "==", "pending")
                    )
                );

            if (!incomingRequestSnapshot.empty) {
                setFoundUser(null);
                showNotification(
                    "This user already sent you a friend request. Check your Requests tab!"
                );
                return;
            }

            const requestSnapshot =
                await getDocs(
                    query(
                        collection(
                            db,
                            "requests"
                        ),
                        where(
                            "sender",
                            "==",
                            user.email
                        ),
                        where(
                            "receiver",
                            "==",
                            found.email
                        ),
                        where(
                            "status",
                            "==",
                            "pending"
                        )
                    )
                );

            if (
                !requestSnapshot.empty
            ) {
                setFoundUser(null);
                showNotification(
                    "Friend request already sent"
                );
                return;
            }

            setFoundUser(found);

        };

    // SEND REQUEST
    const sendRequest =
        async () => {

            if (!foundUser)
                return;

            if (
                foundUser.email ===
                user.email
            ) {
                showNotification(
                    "You cannot add yourself"
                );
                return;
            }

            if (
                friends.some(
                    (friend) =>
                        friend.email ===
                        foundUser.email
                )
            ) {
                showNotification(
                    "This user is already your friend"
                );
                return;
            }

            const requestSnapshot =
                await getDocs(
                    query(
                        collection(
                            db,
                            "requests"
                        ),
                        where(
                            "sender",
                            "==",
                            user.email
                        ),
                        where(
                            "receiver",
                            "==",
                            foundUser.email
                        ),
                        where(
                            "status",
                            "==",
                            "pending"
                        )
                    )
                );

            if (
                !requestSnapshot.empty
            ) {
                showNotification(
                    "Friend request already sent"
                );
                return;
            }

            await addDoc(
                collection(
                    db,
                    "requests"
                ),
                {
                    sender: user.email,
                    receiver:
                        foundUser.email,
                    status: "pending"
                }
            );

            setFoundUser(null);
            setSearchEmail("");

            showNotification(
                "Friend request sent"
            );

        };

    // ACCEPT REQUEST
    const acceptRequest =
        async (req) => {

            const snapshot =
                await getDocs(
                    collection(db, "users")
                );

            const users =
                snapshot.docs.map(
                    (doc) => ({
                        id: doc.id,
                        ...doc.data()
                    })
                );

            const senderUser =
                users.find(
                    (u) =>
                        u.email ===
                        req.sender
                );

            const currentUserDoc =
                users.find(
                    (u) =>
                        u.id ===
                        user.uid
                );

            const currentUsername =
                currentUserDoc?.username ||
                user.email.split(
                    "@"
                )[0];

            if (!senderUser)
                return;

            await updateDoc(
                doc(
                    db,
                    "users",
                    user.uid
                ),
                {
                    friends:
                        arrayUnion({
                            email:
                                senderUser.email,
                            username:
                                senderUser.username
                        })
                }
            );

            await updateDoc(
                doc(
                    db,
                    "users",
                    senderUser.uid
                ),
                {
                    friends:
                        arrayUnion({
                            email: user.email,
                            username: currentUsername
                        })
                }
            );

            await updateDoc(
                doc(
                    db,
                    "requests",
                    req.id
                ),
                {
                    status: "accepted"
                }
            );

        };

    // SEND MESSAGE
    const sendMessage =
        async () => {

            if (
                !message.trim() ||
                !selectedFriend
            )
                return;

            const chatId =
                user.email >
                    selectedFriend.email
                    ? user.email +
                    selectedFriend.email
                    : selectedFriend.email +
                    user.email;

            const encrypted =
                encryptMessage(
                    message
                );

            await addDoc(
                collection(
                    db,
                    "messages"
                ),
                {
                    chatId,

                    sender: user.email,

                    receiver:
                        selectedFriend.email,

                    text: encrypted,

                    seen: false,

                    createdAt:
                        serverTimestamp()
                }
            );

            setMessage("");

        };

    // DELETE FRIEND
    const deleteFriend =
        async () => {

            if (!selectedFriend)
                return;

            const snapshot =
                await getDocs(
                    collection(db, "users")
                );

            const currentUserDoc =
                snapshot.docs.find(
                    (docItem) =>
                        docItem.id ===
                        user.uid
                );

            const friendUserDoc =
                snapshot.docs.find(
                    (docItem) =>
                        docItem.data().email ===
                        selectedFriend.email
                );

            if (!currentUserDoc) {
                showNotification(
                    "Unable to remove friend"
                );
                return;
            }

            const currentUsername =
                currentUserDoc.data()
                    .username ||
                user.email.split(
                    "@"
                )[0];

            const myData = currentUserDoc.data();
            const friendInMyList = (myData.friends || []).find(
                (f) => f.email === selectedFriend.email
            );

            if (friendInMyList) {
                await updateDoc(
                    doc(db, "users", user.uid),
                    {
                        friends: arrayRemove(friendInMyList)
                    }
                );
            }

            if (friendUserDoc) {
                const friendData = friendUserDoc.data();
                const meInFriendList = (friendData.friends || []).find(
                    (f) => f.email === user.email
                );

                if (meInFriendList) {
                    await updateDoc(
                        doc(db, "users", friendUserDoc.id),
                        {
                            friends: arrayRemove(meInFriendList)
                        }
                    );
                }
            }

            setSelectedFriend(null);
            setShowMenu(false);
            showNotification(
                "Friend removed"
            );

        };

    // CLEAR CHAT
    const clearChat =
        async () => {

            if (!selectedFriend)
                return;

            const chatId =
                user.email >
                    selectedFriend.email
                    ? user.email +
                    selectedFriend.email
                    : selectedFriend.email +
                    user.email;

            const q =
                query(
                    collection(db, "messages"),
                    where("chatId", "==", chatId)
                );

            const snapshot =
                await getDocs(q);

            if (
                snapshot.empty
            ) {
                showNotification(
                    "No messages to clear"
                );
                setShowMenu(false);
                return;
            }

            const batch =
                writeBatch(db);

            snapshot.docs.forEach(
                (msgDoc) => {
                    batch.update(
                        doc(
                            db,
                            "messages",
                            msgDoc.id
                        ),
                        {
                            deleted_for: arrayUnion(user.email)
                        }
                    );
                }
            );

            await batch.commit();

            setMessages([]);
            setShowMenu(false);
            showNotification(
                "Chat cleared"
            );

        };

    // Rename friend for current user only
    const renameFriend = async () => {
        if (!renameModal.friendEmail || !renameModal.newName.trim()) {
            showNotification("Please enter a name");
            return;
        }

        const newAliases = {
            ...friendAliases,
            [renameModal.friendEmail]: renameModal.newName.trim()
        };

        setFriendAliases(newAliases);
        localStorage.setItem(
            `friendAliases_${user.uid}`,
            JSON.stringify(newAliases)
        );

        setRenameModal({ visible: false, friendEmail: "", newName: "" });
        showNotification("Friend renamed");
    };

    // Load friend aliases from localStorage
    useEffect(() => {
        const stored = localStorage.getItem(`friendAliases_${user.uid}`);
        if (stored) {
            setFriendAliases(JSON.parse(stored));
        }
    }, [user.uid]);

    // Get display name for friend (alias or original name)
    const getFriendDisplayName = (friend) => {
        return friendAliases[friend.email] || friend.username;
    };

    const handleLogout =
        async () => {

            setShowSidebarMenu(false);
            signOut(auth);

        };

    // CHAT LIST WITH LAST MESSAGE
    const chatList =
        useMemo(() => {

            return friends
                .map((friend) => {

                    const friendMessages =
                        allMessages.filter(
                            (msg) => {

                                return (
                                    (
                                        (
                                            msg.sender ===
                                            friend.email &&
                                            msg.receiver ===
                                            user.email
                                        ) ||

                                        (
                                            msg.sender ===
                                            user.email &&
                                            msg.receiver ===
                                            friend.email
                                        )
                                    ) &&
                                    !(msg.deleted_for && msg.deleted_for.includes(user.email))
                                );

                            }
                        );

                    const lastMessage =
                        friendMessages[
                        friendMessages.length - 1
                        ];

                    const unreadCount =
                        friendMessages.filter(
                            (msg) =>
                                msg.sender ===
                                friend.email &&
                                msg.receiver ===
                                user.email &&
                                msg.seen === false
                        ).length;

                    return {
                        ...friend,
                        lastMessage,
                        unreadCount
                    };

                })

                .sort((a, b) => {

                    const aTime =
                        a.lastMessage
                            ?.createdAt
                            ?.seconds || 0;

                    const bTime =
                        b.lastMessage
                            ?.createdAt
                            ?.seconds || 0;

                    return bTime - aTime;

                });

        }, [
            friends,
            allMessages,
            user.email
        ]);

    return (

        <div className={`main-chat ${selectedFriend ? "chat-open" : ""}`}>

            {/* SIDEBAR */}
            <div className="sidebar">

                <div className="sidebar-header">

                    <h1 className="sidebar-title">
                        NovaChat
                    </h1>

                    <div className="sidebar-actions">

                        <button
                            className="sidebar-menu-btn"
                            onClick={() =>
                                setShowSidebarMenu(
                                    !showSidebarMenu
                                )
                            }
                        >
                            ⋮
                        </button>

                        {showSidebarMenu && (

                            <div className="sidebar-dropdown">

                                <button
                                    onClick={() => {
                                        openConfirmModal({
                                            title: "Confirm Logout",
                                            message: `Are you sure you want to logout from ${user.email}?`,
                                            confirmText: "Logout",
                                            cancelText: "Cancel",
                                            onConfirm: async () => {
                                                await handleLogout();
                                                closeConfirmModal();
                                            }
                                        });
                                    }}
                                >
                                    Logout
                                </button>

                            </div>

                        )}

                    </div>

                </div>

                {notification && (
                    <div className="sidebar-notification">
                        {notification}
                    </div>
                )}

                {/* TABS WITH SEARCH */}
                <div className="sidebar-tabs">

                    <button
                        className={
                            activeTab === "chats"
                                ? "active-tab"
                                : ""
                        }

                        onClick={() =>
                            setActiveTab("chats")
                        }
                    >
                        Chats
                    </button>

                    <button
                        className={
                            activeTab === "requests"
                                ? "active-tab"
                                : ""
                        }

                        onClick={() =>
                            setActiveTab("requests")
                        }
                    >
                        Requests

                        {requests.length > 0 && (

                            <span className="request-count">

                                {requests.length}

                            </span>

                        )}

                    </button>

                    <button
                        className={
                            activeTab === "add-friend"
                                ? "active-tab"
                                : ""
                        }

                        onClick={() =>
                            setActiveTab("add-friend")
                        }
                    >
                        + Add Friend
                    </button>

                    {activeTab === "chats" && (
                        <input
                            type="text"
                            placeholder="Search name..."
                            value={searchFriendName}
                            onChange={(e) => setSearchFriendName(e.target.value)}
                            style={{
                                marginLeft: 'auto',
                                padding: '6px 12px',
                                borderRadius: '8px',
                                border: 'none',
                                background: 'rgba(255,255,255,0.1)',
                                color: 'white',
                                fontSize: '13px',
                                minWidth: '120px'
                            }}
                        />
                    )}

                </div>

                {/* ADD FRIEND TAB */}
                {activeTab === "add-friend" && (
                    <div className="search-box" style={{ marginTop: '12px' }}>

                        <input
                            type="text"
                            placeholder="Search by email..."
                            value={searchEmail}
                            onChange={(e) =>
                                setSearchEmail(
                                    e.target.value
                                )
                            }
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    searchUser();
                                }
                            }}
                        />

                        <button
                            onClick={searchUser}
                        >
                            Search
                        </button>

                    </div>
                )}

                {/* FOUND USER */}
                {foundUser && activeTab === "add-friend" && (

                    <div className="found-user">

                        <div>

                            <h4>
                                {foundUser.username}
                            </h4>

                            <p>
                                {foundUser.email}
                            </p>

                        </div>

                        {foundUser.email !==
                            user.email && (

                                <button
                                    onClick={
                                        sendRequest
                                    }
                                >
                                    Add
                                </button>

                            )}

                    </div>

                )}

                {/* REQUESTS */}
                {
                    activeTab === "requests" &&

                    requests.map((req) => (

                        <div
                            key={req.id}
                            className="request-item"
                        >

                            <div>

                                <h4>
                                    {
                                        req.sender.split(
                                            "@"
                                        )[0]
                                    }
                                </h4>

                                <p>
                                    sent friend request
                                </p>

                            </div>

                            <button
                                onClick={() =>
                                    acceptRequest(req)
                                }
                            >
                                Accept
                            </button>

                        </div>

                    ))
                }

                {/* CHATS */}
                {
                    activeTab === "chats" &&

                    chatList
                        .filter((friend) =>
                            getFriendDisplayName(friend)
                                .toLowerCase()
                                .includes(searchFriendName.toLowerCase())
                        )
                        .map(
                        (
                            friend,
                            index
                        ) => (

                            <div
                                key={index}
                                className={
                                    selectedFriend?.email ===
                                        friend.email
                                        ? "chat-item active-chat"
                                        : "chat-item"
                                }

                                onClick={() =>
                                    setSelectedFriend(
                                        friend
                                    )
                                }
                            >

                                <div className="chat-avatar">

                                    {getFriendDisplayName(friend)
                                        .charAt(0)
                                        .toUpperCase()}

                                </div>

                                <div className="chat-info">

                                    <h4>
                                        {getFriendDisplayName(friend)}
                                    </h4>

                                    <p>

                                        {friend.lastMessage ? (
                                            friend.lastMessage.fileType ?
                                                friend.lastMessage.originalName || 'Attachment' :
                                                decryptMessage(friend.lastMessage.text)
                                        ) : (
                                            "Tap to chat"
                                        )}

                                    </p>

                                </div>

                                <div className="chat-meta">

                                     <span>

                                         {friend.lastMessage && friend.lastMessage.createdAt
                                             ? formatTimestamp(friend.lastMessage.createdAt)
                                             : ""}

                                     </span>

                                    {friend.unreadCount >
                                        0 && (

                                            <div className="unread-badge">

                                                {
                                                    friend.unreadCount
                                                }

                                            </div>

                                        )}

                                </div>

                            </div>

                        )
                    )
                }


            </div>

            {/* CHAT AREA */}
            <div className="chat-area">

                {selectedFriend ? (

                    <>

                        {/* TOP */}
                        <div className="chat-top">

                            <div className="chat-top-left">

                                <button
                                    className="back-btn"

                                    onClick={() => {

                                        setSelectedFriend(null);

                                    }}
                                >
                                    ←
                                </button>

                                <div>

                                    <h2>
                                        {
                                            getFriendDisplayName(selectedFriend)
                                        }
                                    </h2>

                                    <p>
                                        {
                                            selectedFriend.email
                                        }
                                    </p>

                                </div>

                            </div>

                            {/* CALL BUTTONS */}
                            <div className="chat-top-actions">

                                <button
                                    className="call-btn"
                                    onClick={handleVoiceCall}
                                    title="Voice Call"
                                >
                                    ☎️
                                </button>

                                <button
                                    className="call-btn"
                                    onClick={handleVideoCall}
                                    title="Video Call"
                                >
                                    📹
                                </button>

                            </div>

                            {/* MENU */}
                            <div className="chat-menu">

                                <button
                                    className="menu-btn"

                                    onClick={() => {

                                        setShowMenu(
                                            !showMenu
                                        );

                                    }}
                                >
                                    ⋮
                                </button>

                                {showMenu && (

                                    <div className="dropdown-menu">

                                        <button
                                            onClick={() => {
                                                openConfirmModal({
                                                    title: "Remove Friend",
                                                    message:
                                                        "Are you sure you want to remove this friend?",
                                                    confirmText: "Remove",
                                                    cancelText: "Cancel",
                                                    onConfirm: async () => {
                                                        await deleteFriend();
                                                        closeConfirmModal();
                                                    }
                                                });
                                            }}
                                        >
                                            Delete Friend
                                        </button>

                                        <button
                                            onClick={() => {
                                                openConfirmModal({
                                                    title: "Clear Chat",
                                                    message:
                                                        "Are you sure you want to clear this chat?",
                                                    confirmText: "Clear",
                                                    cancelText: "Cancel",
                                                    onConfirm: async () => {
                                                        await clearChat();
                                                        closeConfirmModal();
                                                    }
                                                });
                                            }}
                                        >
                                            Clear Chat
                                        </button>

                                        <button
                                            onClick={() => {
                                                setRenameModal({
                                                    visible: true,
                                                    friendEmail: selectedFriend.email,
                                                    newName: getFriendDisplayName(selectedFriend)
                                                });
                                                setShowMenu(false);
                                            }}
                                        >
                                            Rename Friend
                                        </button>

                                    </div>

                                )}

                            </div>

                        </div>

                        {selectionMode && (
                            <div className="message-selection-toolbar">
                                <div>
                                    <strong>{selectedMessageIds.length || 0}</strong> selected
                                </div>
                                <div className="selection-actions">
                                    <button
                                        type="button"
                                        className="selection-cancel-btn"
                                        onClick={clearSelectionMode}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        className="selection-delete-btn"
                                        disabled={selectedMessageIds.length === 0}
                                        onClick={() => {
                                            openConfirmModal({
                                                title: "Delete selected messages",
                                                message: "Are you sure you want to delete the selected messages for everyone?",
                                                confirmText: "Delete",
                                                cancelText: "Cancel",
                                                onConfirm: async () => {
                                                    await deleteSelectedMessages();
                                                    closeConfirmModal();
                                                }
                                            });
                                        }}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* MESSAGES */}
                        <div className="messages">

                            {messages.map((msg) => {
                                const isMine = msg.sender === user.email;
                                return (
                                    <div
                                        key={msg.id}
                                        className={isMine ? "my-message" : "other-message"}
                                    >
                                        <div className="message-row">
                                            {selectionMode && (
                                                <button
                                                    type="button"
                                                    className={`message-select-btn ${selectedMessageIds.includes(msg.id) ? 'selected' : ''}`}
                                                    onClick={() => toggleMessageSelection(msg.id)}
                                                    aria-label="Select message"
                                                >
                                                    <span className="select-checkmark" />
                                                </button>
                                            )}
                                            <div className="message-body">
                                                <div className="message-bubble">
                                                    {msg.fileType ? (
                                                        <>
                                                            {msg.fileType.startsWith('image/') && (
                                                                <button
                                                                    type="button"
                                                                    className="message-image-button"
                                                                    onClick={() => openImagePreview(msg.text, msg.originalName)}
                                                                >
                                                                    <img src={msg.text} alt={msg.originalName || 'image'} className="message-media" />
                                                                </button>
                                                            )}

                                                            {msg.fileType.startsWith('video/') && (
                                                                <video controls src={msg.text} className="message-media" />
                                                            )}

                                                            {msg.fileType.startsWith('audio/') && (
                                                                <div className="message-audio">
                                                                    <audio controls src={msg.text} />
                                                                </div>
                                                            )}

                                                            {!msg.fileType.startsWith('image/') && !msg.fileType.startsWith('video/') && !msg.fileType.startsWith('audio/') && (
                                                                <a href={msg.text} target="_blank" rel="noreferrer" className="message-file-link">
                                                                    {msg.originalName || 'Attachment'}
                                                                </a>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <p className="message-text">{decryptMessage(msg.text)}</p>
                                                    )}
                                                </div>
                                                {!selectionMode && (
                                                    <div className="message-actions">
                                                        <button
                                                            type="button"
                                                            className="message-options-btn"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setActiveMessageMenu(activeMessageMenu === msg.id ? null : msg.id);
                                                            }}
                                                            aria-label="Message options"
                                                        >
                                                            ⋮
                                                        </button>
                                                        {activeMessageMenu === msg.id && (
                                                            <div className="message-options-dropdown">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setSelectionMode(true);
                                                                        setActiveMessageMenu(null);
                                                                    }}
                                                                >
                                                                    Select chat
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        deleteMessageForMe(msg.id);
                                                                    }}
                                                                >
                                                                    Delete for me
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        openConfirmModal({
                                                                            title: "Delete message",
                                                                            message: "Delete this message for everyone?",
                                                                            confirmText: "Delete",
                                                                            cancelText: "Cancel",
                                                                            onConfirm: async () => {
                                                                                await deleteMessageFromAll(msg.id);
                                                                                closeConfirmModal();
                                                                            }
                                                                        });
                                                                    }}
                                                                >
                                                                    Delete for all
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div className="message-meta">
                                            {formatTimestamp(msg.createdAt)}
                                        </div>
                                    </div>
                                );
                            })}

                            <div ref={messagesEndRef} />
                        </div>

                        {/* INPUT */}
                        <div className="message-input">

                            <input
                                type="file"
                                ref={fileInputRef}
                                onChange={handleFileSelect}
                                style={{ display: "none" }}
                                accept="image/*,video/*,audio/*"
                            />

                            {pendingUpload && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12, background: 'rgba(255,255,255,0.04)', borderRadius: 16, overflow: 'hidden' }}>
                                    {pendingUpload.file.type.startsWith('image/') && (
                                        <img src={pendingUpload.previewUrl} alt="preview" style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 14, display: 'block', background: 'transparent' }} />
                                    )}
                                    {pendingUpload.file.type.startsWith('video/') && (
                                        <video controls src={pendingUpload.previewUrl} style={{ width: 120, borderRadius: 14, display: 'block', background: 'transparent' }} muted playsInline />
                                    )}
                                    {pendingUpload.file.type.startsWith('audio/') && (
                                        <audio controls src={pendingUpload.previewUrl} style={{ width: 180, display: 'block', background: 'transparent' }} />
                                    )}
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <strong style={{ display: 'block', fontSize: 12 }}>{pendingUpload.file.name}</strong>
                                        <div style={{ height: 6, width: '100%', background: 'rgba(255,255,255,0.1)', borderRadius: 4, marginTop: 8 }}>
                                            <div style={{ width: `${uploadProgress}%`, height: '100%', background: '#5b5bff', borderRadius: 4 }} />
                                        </div>
                                        <span style={{ fontSize: 12, color: '#cbd5e1' }}>{uploadProgress}%</span>
                                    </div>
                                </div>
                            )}

                            <div className="message-input-row" style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
                                <button
                                    className="file-upload-btn"
                                    onClick={() => fileInputRef.current?.click()}
                                    title="Upload image/video/audio"
                                >
                                    +
                                </button>

                                <input
                                    ref={messageInputRef}
                                    type="text"
                                    placeholder="Type message..."
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    onFocus={() => {
                                        setTimeout(() => {
                                            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                                        }, 120);
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            sendMessage();
                                        }
                                    }}
                                    style={{ flex: 1, minWidth: 0 }}
                                />

                                <button className="send-button" onClick={sendMessage} disabled={isUploading}>
                                    <span className="send-label">{isUploading ? 'Sending...' : 'Send'}</span>
                                    <span className="send-icon">➤</span>
                                </button>

                                <button
                                    className="record-button"
                                    onClick={() => (isRecording ? stopRecording() : startRecording())}
                                    title={isRecording ? 'Stop recording' : 'Record voice note'}
                                >
                                    {isRecording ? 'Stop' : '🎤'}
                                </button>
                            </div>

                        </div>

                    </>

                ) : (

                    <div className="empty-chat">
                        <div className="empty-chat-illustration">
                            <div className="illustration-glow-ring"></div>
                            <svg viewBox="0 0 24 24">
                                <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/>
                            </svg>
                        </div>
                        <h1>Welcome to NovaChat</h1>
                        <p>Select a friend from the sidebar or click "+ Add Friend" to start encryption-backed conversations.</p>
                    </div>

                )}

            </div>

            {previewImage && (
                <div className="image-preview-overlay" onClick={closeImagePreview}>
                    <div className="image-preview-box" onClick={(e) => e.stopPropagation()}>
                        <img src={previewImage} alt={previewImageName || 'preview'} />
                        <div className="image-preview-actions">
                            <button type="button" onClick={downloadImage}>
                                Save to gallery
                            </button>
                            <button type="button" onClick={closeImagePreview}>
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {renameModal.visible && (
                <div className="app-modal-overlay">
                    <div className="app-modal-box">
                        <h3>Rename Friend</h3>
                        <input
                            type="text"
                            value={renameModal.newName}
                            onChange={(e) =>
                                setRenameModal({ ...renameModal, newName: e.target.value })
                            }
                            placeholder="Enter new name"
                            style={{
                                width: '100%',
                                padding: '8px 12px',
                                marginBottom: '16px',
                                border: '1px solid rgba(255,255,255,0.2)',
                                borderRadius: '8px',
                                background: 'rgba(255,255,255,0.05)',
                                color: 'white',
                                fontSize: '14px',
                                boxSizing: 'border-box'
                            }}
                            onKeyPress={(e) => {
                                if (e.key === 'Enter') {
                                    renameFriend();
                                }
                            }}
                            autoFocus
                        />
                        <div className="app-modal-buttons">
                            <button
                                className="cancel-btn"
                                onClick={() => setRenameModal({ visible: false, friendEmail: "", newName: "" })}
                            >
                                Cancel
                            </button>
                            <button
                                className="confirm-btn"
                                onClick={renameFriend}
                            >
                                Rename
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {confirmModal.visible && (
                <div className="app-modal-overlay">
                    <div className="app-modal-box">
                        <h3>{confirmModal.title}</h3>
                        <p>{confirmModal.message}</p>
                        <div className="app-modal-buttons">
                            <button
                                className="cancel-btn"
                                onClick={closeConfirmModal}
                            >
                                {confirmModal.cancelText}
                            </button>
                            <button
                                className="confirm-btn"
                                onClick={async () => {
                                    if (confirmModal.onConfirm) {
                                        await confirmModal.onConfirm();
                                    }
                                }}
                            >
                                {confirmModal.confirmText}
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>

    );
}

export default Chat;