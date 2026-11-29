import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { ChatMessage, FriendItem, FriendRequestItem, PublicUser } from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

const AVATAR_PALETTE = [
  '#0F766E',
  '#0369A1',
  '#B45309',
  '#4338CA',
  '#BE123C',
  '#15803D',
  '#7C2D12',
  '#0E7490',
];

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export function pairId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

async function hashLocalPasscode(password: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const encoded = new TextEncoder().encode(`${saltHex}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const hashHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${saltHex}:${hashHex}`;
}

function generateRandomFiveDigitCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const num = 10000 + (arr[0] % 90000);
  return String(num);
}

export async function getUserProfile(uid: string): Promise<PublicUser | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: String(d.uid),
      firstName: String(d.firstName),
      lastName: String(d.lastName),
      fullName: String(d.fullName),
      code: String(d.code),
      avatarColor: String(d.avatarColor),
      createdAt: toMillis(d.createdAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createUserProfile(
  uid: string,
  firstName: string,
  lastName: string,
  password?: string,
): Promise<PublicUser> {
  const cleanFirst = firstName.trim().replace(/\s+/g, ' ');
  const cleanLast = lastName.trim().replace(/\s+/g, ' ');
  if (cleanFirst.length < 1 || cleanFirst.length > 30) {
    throw new Error('الاسم الأول يجب أن يكون بين حرف و30 حرفاً');
  }
  if (cleanLast.length < 1 || cleanLast.length > 30) {
    throw new Error('الاسم الثاني يجب أن يكون بين حرف و30 حرفاً');
  }
  if (password && password.length > 0 && (password.length < 4 || password.length > 100)) {
    throw new Error('كلمة المرور يجب أن تكون 4 أحرف على الأقل');
  }

  let selectedCode: string | null = null;
  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = generateRandomFiveDigitCode();
    try {
      const existingCode = await getDoc(doc(db, 'codeIndex', candidate));
      if (!existingCode.exists()) {
        selectedCode = candidate;
        break;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `codeIndex/${candidate}`);
    }
  }

  if (!selectedCode) {
    throw new Error('تعذر توليد رمز فريد، يرجى المحاولة مرة أخرى');
  }

  const avatarColor = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
  const fullName = `${cleanFirst} ${cleanLast}`;

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), {
    uid,
    firstName: cleanFirst,
    lastName: cleanLast,
    fullName,
    code: selectedCode,
    avatarColor,
    online: true,
    lastSeen: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'codeIndex', selectedCode), {
    uid,
    code: selectedCode,
    firstName: cleanFirst,
    lastName: cleanLast,
    fullName,
    avatarColor,
    createdAt: serverTimestamp(),
  });

  if (password && password.trim().length >= 4) {
    const passwordHash = await hashLocalPasscode(password);
    batch.set(doc(db, 'users', uid, 'credentials', 'passcode'), {
      uid,
      passwordHash,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  return {
    id: uid,
    firstName: cleanFirst,
    lastName: cleanLast,
    fullName,
    code: selectedCode,
    avatarColor,
    createdAt: Date.now(),
  };
}

export async function updatePresence(uid: string, online: boolean): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      online,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function sendFriendRequestByCode(
  currentUser: PublicUser,
  rawCode: string,
): Promise<{ autoAccepted: boolean; message: string }> {
  const code = rawCode.trim();
  if (!/^\d{5}$/.test(code)) {
    throw new Error('يرجى إدخال رمز صحيح مكون من 5 أرقام');
  }
  if (code === currentUser.code) {
    throw new Error('لا يمكنك إضافة نفسك كصديق');
  }

  let targetSnap;
  try {
    targetSnap = await getDoc(doc(db, 'codeIndex', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `codeIndex/${code}`);
  }

  if (!targetSnap.exists()) {
    throw new Error('لم يتم العثور على مستخدم بهذا الرمز');
  }

  const target = targetSnap.data();
  const targetUid = String(target.uid);
  if (targetUid === currentUser.id) {
    throw new Error('لا يمكنك إضافة نفسك كصديق');
  }

  const fId = pairId(currentUser.id, targetUid);
  let friendshipSnap;
  try {
    friendshipSnap = await getDoc(doc(db, 'friendships', fId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendships/${fId}`);
  }
  if (friendshipSnap.exists()) {
    throw new Error('أنتما أصدقاء بالفعل');
  }

  // Check if the other user already sent us a pending request -> auto-accept!
  const reverseReqId = `${targetUid}_${currentUser.id}`;
  let reverseSnap;
  try {
    reverseSnap = await getDoc(doc(db, 'friendRequests', reverseReqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendRequests/${reverseReqId}`);
  }

  if (reverseSnap.exists() && reverseSnap.data().status === 'pending') {
    const reqData = reverseSnap.data();
    const isCurrentUserA = currentUser.id < targetUid;
    const batch = writeBatch(db);
    batch.update(doc(db, 'friendRequests', reverseReqId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'friendships', fId), {
      id: fId,
      requestId: reverseReqId,
      userAUid: isCurrentUserA ? currentUser.id : targetUid,
      userBUid: isCurrentUserA ? targetUid : currentUser.id,
      userAFirstName: isCurrentUserA ? currentUser.firstName : String(reqData.fromFirstName),
      userALastName: isCurrentUserA ? currentUser.lastName : String(reqData.fromLastName),
      userAName: isCurrentUserA ? currentUser.fullName : String(reqData.fromName),
      userACode: isCurrentUserA ? currentUser.code : String(reqData.fromCode),
      userAColor: isCurrentUserA ? currentUser.avatarColor : String(reqData.fromColor),
      userBFirstName: isCurrentUserA ? String(reqData.fromFirstName) : currentUser.firstName,
      userBLastName: isCurrentUserA ? String(reqData.fromLastName) : currentUser.lastName,
      userBName: isCurrentUserA ? String(reqData.fromName) : currentUser.fullName,
      userBCode: isCurrentUserA ? String(reqData.fromCode) : currentUser.code,
      userBColor: isCurrentUserA ? String(reqData.fromColor) : currentUser.avatarColor,
      lastMessageText: '',
      lastMessageSenderUid: '',
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `friendships/${fId}`);
    }

    return {
      autoAccepted: true,
      message: `أنتما الآن أصدقاء مع ${String(target.fullName)}`,
    };
  }

  const reqId = `${currentUser.id}_${targetUid}`;
  let existingReqSnap;
  try {
    existingReqSnap = await getDoc(doc(db, 'friendRequests', reqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendRequests/${reqId}`);
  }

  if (existingReqSnap.exists()) {
    const status = existingReqSnap.data().status;
    if (status === 'pending') {
      throw new Error('تم إرسال طلب صداقة لهذا المستخدم مسبقاً وهو قيد الانتظار');
    }
    if (status === 'declined') {
      try {
        await deleteDoc(doc(db, 'friendRequests', reqId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `friendRequests/${reqId}`);
      }
    }
  }

  try {
    await setDoc(doc(db, 'friendRequests', reqId), {
      id: reqId,
      fromUid: currentUser.id,
      toUid: targetUid,
      fromFirstName: currentUser.firstName,
      fromLastName: currentUser.lastName,
      fromName: currentUser.fullName,
      fromCode: currentUser.code,
      fromColor: currentUser.avatarColor,
      toFirstName: String(target.firstName),
      toLastName: String(target.lastName),
      toName: String(target.fullName),
      toCode: String(target.code),
      toColor: String(target.avatarColor),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendRequests/${reqId}`);
  }

  return {
    autoAccepted: false,
    message: `تم إرسال طلب الصداقة إلى ${String(target.fullName)}`,
  };
}

export async function respondToFriendRequestDoc(
  requestId: string,
  action: 'accept' | 'decline',
): Promise<string | null> {
  const reqRef = doc(db, 'friendRequests', requestId);
  if (action === 'decline') {
    try {
      await updateDoc(reqRef, {
        status: 'declined',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${requestId}`);
    }
    return null;
  }

  let snap;
  try {
    snap = await getDoc(reqRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendRequests/${requestId}`);
  }
  if (!snap.exists()) {
    throw new Error('طلب الصداقة غير موجود');
  }
  const d = snap.data();
  const fromUid = String(d.fromUid);
  const toUid = String(d.toUid);
  const fId = pairId(fromUid, toUid);
  const isFromA = fromUid < toUid;

  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: 'accepted',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'friendships', fId), {
    id: fId,
    requestId,
    userAUid: isFromA ? fromUid : toUid,
    userBUid: isFromA ? toUid : fromUid,
    userAFirstName: isFromA ? String(d.fromFirstName) : String(d.toFirstName),
    userALastName: isFromA ? String(d.fromLastName) : String(d.toLastName),
    userAName: isFromA ? String(d.fromName) : String(d.toName),
    userACode: isFromA ? String(d.fromCode) : String(d.toCode),
    userAColor: isFromA ? String(d.fromColor) : String(d.toColor),
    userBFirstName: isFromA ? String(d.toFirstName) : String(d.fromFirstName),
    userBLastName: isFromA ? String(d.toLastName) : String(d.fromLastName),
    userBName: isFromA ? String(d.toName) : String(d.fromName),
    userBCode: isFromA ? String(d.toCode) : String(d.fromCode),
    userBColor: isFromA ? String(d.toColor) : String(d.fromColor),
    lastMessageText: '',
    lastMessageSenderUid: '',
    lastMessageAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendships/${fId}`);
  }

  return fromUid;
}

export async function cancelFriendRequestDoc(requestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendRequests', requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendRequests/${requestId}`);
  }
}

export function subscribeFriendRequests(
  uid: string,
  onIncoming: (items: FriendRequestItem[]) => void,
  onSent: (items: FriendRequestItem[]) => void,
): Unsubscribe {
  const qIncoming = query(collection(db, 'friendRequests'), where('toUid', '==', uid));
  const qSent = query(collection(db, 'friendRequests'), where('fromUid', '==', uid));

  const unsub1 = onSnapshot(
    qIncoming,
    (snap) => {
      const items: FriendRequestItem[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.status !== 'pending') return;
        items.push({
          id: docSnap.id,
          status: 'pending',
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
          user: {
            id: String(d.fromUid),
            firstName: String(d.fromFirstName),
            lastName: String(d.fromLastName),
            fullName: String(d.fromName),
            code: String(d.fromCode),
            avatarColor: String(d.fromColor),
            createdAt: toMillis(d.createdAt),
          },
        });
      });
      items.sort((a, b) => b.createdAt - a.createdAt);
      onIncoming(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests'),
  );

  const unsub2 = onSnapshot(
    qSent,
    (snap) => {
      const items: FriendRequestItem[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.status !== 'pending') return;
        items.push({
          id: docSnap.id,
          status: 'pending',
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
          user: {
            id: String(d.toUid),
            firstName: String(d.toFirstName),
            lastName: String(d.toLastName),
            fullName: String(d.toName),
            code: String(d.toCode),
            avatarColor: String(d.toColor),
            createdAt: toMillis(d.createdAt),
          },
        });
      });
      items.sort((a, b) => b.createdAt - a.createdAt);
      onSent(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests'),
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export function subscribeFriendships(
  uid: string,
  onFriends: (friends: FriendItem[]) => void,
): Unsubscribe {
  const mapA = new Map<string, FriendItem>();
  const mapB = new Map<string, FriendItem>();

  const emitMerged = () => {
    const merged = new Map<string, FriendItem>();
    for (const [k, v] of mapA.entries()) merged.set(k, v);
    for (const [k, v] of mapB.entries()) merged.set(k, v);
    const list = Array.from(merged.values()).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    onFriends(list);
  };

  const toFriend = (id: string, d: Record<string, unknown>, isMeA: boolean): FriendItem => ({
    id: isMeA ? String(d.userBUid) : String(d.userAUid),
    friendshipId: id,
    firstName: isMeA ? String(d.userBFirstName) : String(d.userAFirstName),
    lastName: isMeA ? String(d.userBLastName) : String(d.userALastName),
    fullName: isMeA ? String(d.userBName) : String(d.userAName),
    code: isMeA ? String(d.userBCode) : String(d.userACode),
    avatarColor: isMeA ? String(d.userBColor) : String(d.userAColor),
    createdAt: toMillis(d.createdAt),
    online: false,
    lastMessageText: String(d.lastMessageText ?? ''),
    lastMessageSenderId: String(d.lastMessageSenderUid ?? ''),
    lastMessageAt: toMillis(d.lastMessageAt ?? d.createdAt),
  });

  const qA = query(collection(db, 'friendships'), where('userAUid', '==', uid));
  const qB = query(collection(db, 'friendships'), where('userBUid', '==', uid));

  const unsubA = onSnapshot(
    qA,
    (snap) => {
      mapA.clear();
      snap.forEach((docSnap) => {
        mapA.set(docSnap.id, toFriend(docSnap.id, docSnap.data(), true));
      });
      emitMerged();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendships'),
  );

  const unsubB = onSnapshot(
    qB,
    (snap) => {
      mapB.clear();
      snap.forEach((docSnap) => {
        mapB.set(docSnap.id, toFriend(docSnap.id, docSnap.data(), false));
      });
      emitMerged();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendships'),
  );

  return () => {
    unsubA();
    unsubB();
  };
}

export function subscribeUserPresence(
  friendUid: string,
  onPresence: (online: boolean) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'users', friendUid),
    (snap) => {
      if (snap.exists()) {
        onPresence(Boolean(snap.data().online));
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, `users/${friendUid}`),
  );
}

export function subscribeMessages(
  friendshipId: string,
  myUid: string,
  onMessages: (messages: ChatMessage[]) => void,
): Unsubscribe {
  const sentMap = new Map<string, ChatMessage>();
  const recvMap = new Map<string, ChatMessage>();

  const emitMerged = () => {
    const merged = new Map<string, ChatMessage>();
    for (const [k, v] of sentMap.entries()) merged.set(k, v);
    for (const [k, v] of recvMap.entries()) merged.set(k, v);
    const sorted = Array.from(merged.values()).sort((a, b) => a.createdAt - b.createdAt);
    onMessages(sorted);
  };

  const toMessage = (id: string, d: Record<string, unknown>): ChatMessage => ({
    id,
    senderId: String(d.senderUid),
    receiverId: String(d.receiverUid),
    text: String(d.text),
    createdAt: toMillis(d.createdAt),
    readAt: d.readAt ? toMillis(d.readAt) : null,
  });

  const msgsCol = collection(db, 'friendships', friendshipId, 'messages');
  const qSent = query(msgsCol, where('senderUid', '==', myUid));
  const qRecv = query(msgsCol, where('receiverUid', '==', myUid));

  const unsub1 = onSnapshot(
    qSent,
    (snap) => {
      sentMap.clear();
      snap.forEach((docSnap) => {
        sentMap.set(docSnap.id, toMessage(docSnap.id, docSnap.data()));
      });
      emitMerged();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `friendships/${friendshipId}/messages`),
  );

  const unsub2 = onSnapshot(
    qRecv,
    (snap) => {
      recvMap.clear();
      snap.forEach((docSnap) => {
        recvMap.set(docSnap.id, toMessage(docSnap.id, docSnap.data()));
      });
      emitMerged();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `friendships/${friendshipId}/messages`),
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export async function sendChatMessage(
  friendshipId: string,
  senderUid: string,
  receiverUid: string,
  rawText: string,
): Promise<void> {
  const text = rawText.trim();
  if (text.length < 1 || text.length > 2000) {
    throw new Error('الرسالة يجب أن تكون بين حرف واحد و2000 حرف');
  }

  const msgId = crypto.randomUUID();
  const batch = writeBatch(db);
  batch.set(doc(db, 'friendships', friendshipId, 'messages', msgId), {
    id: msgId,
    senderUid,
    receiverUid,
    text,
    createdAt: serverTimestamp(),
    readAt: null,
  });
  batch.update(doc(db, 'friendships', friendshipId), {
    lastMessageText: text.slice(0, 250),
    lastMessageSenderUid: senderUid,
    lastMessageAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendships/${friendshipId}/messages/${msgId}`);
  }
}

export async function markMessagesRead(
  friendshipId: string,
  unreadMessageIds: string[],
): Promise<void> {
  if (unreadMessageIds.length === 0) return;
  const batch = writeBatch(db);
  for (const msgId of unreadMessageIds) {
    batch.update(doc(db, 'friendships', friendshipId, 'messages', msgId), {
      readAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendships/${friendshipId}/messages`);
  }
}

export async function setTypingStatus(
  friendshipId: string,
  uid: string,
  isTyping: boolean,
): Promise<void> {
  const path = `friendships/${friendshipId}/typing/${uid}`;
  try {
    await setDoc(doc(db, 'friendships', friendshipId, 'typing', uid), {
      uid,
      isTyping,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeFriendTyping(
  friendshipId: string,
  friendUid: string,
  onTyping: (isTyping: boolean) => void,
): Unsubscribe {
  const path = `friendships/${friendshipId}/typing/${friendUid}`;
  return onSnapshot(
    doc(db, 'friendships', friendshipId, 'typing', friendUid),
    (snap) => {
      if (!snap.exists()) {
        onTyping(false);
        return;
      }
      const d = snap.data();
      const updatedMs = toMillis(d.updatedAt);
      const isFresh = Date.now() - updatedMs < 8000;
      onTyping(Boolean(d.isTyping) && isFresh);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path),
  );
}
