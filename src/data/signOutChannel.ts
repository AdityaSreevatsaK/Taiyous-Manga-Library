/** Tells this browser's other tabs that the user signed out. The message is a
 * fixed word: no account, session, catalogue or draft data is sent. A channel
 * never receives its own messages, so any message means another tab signed out. */
export function openSignOutChannel(onSignedOut:()=>void):{announce:()=>void;close:()=>void}{
 const channel=new BroadcastChannel('taiyou-manga:session');
 channel.onmessage=onSignedOut;
 return {announce:()=>channel.postMessage('signed-out'),close:()=>channel.close()};
}
