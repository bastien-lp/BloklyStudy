/**
 * RoomSession — draws the session given by useRoomSession.
 * --------------------------------------------------------------------------
 *   - <RoomSessionBar>   the live bar above the conversation;
 *   - <RoomSessionViews> the "new session" window and the full-screen views.
 *     Render it outside the conversation's card: they cover the screen.
 *
 * Both reuse the group sessions' own parts (GroupSessionPanel), so a session
 * for two looks and works like any other.
 *
 * Props: { room (useRoomSession), ringStyle, duoWith (the friend's name) }
 */

import { AnimatePresence } from 'motion/react';
import { GroupSessionBar, NewSessionModal, SessionFocusView, SessionFullscreen } from '../GroupSessionPanel';

const remaining = ({ phase }) => (phase.phaseMs > 0 ? phase.leftMs / phase.phaseMs : 0);

export function RoomSessionBar({ room, ringStyle = 'default' }) {
  return (
    <AnimatePresence>
      {room.visible && (
        <GroupSessionBar
          session={room.session} participants={room.participants}
          phase={room.phase.phase} round={room.phase.round} leftMs={room.phase.leftMs} remainingPct={remaining(room)}
          paused={room.paused} joined={room.joined} isHost={room.isHost} ringStyle={ringStyle}
          onJoin={room.join} onLeave={room.leave} onStart={room.start} onPause={room.pause} onResume={room.resume}
          onSkip={room.skip} onEnd={room.end} onClose={room.close} onFullscreen={room.openFullscreen} />
      )}
    </AnimatePresence>
  );
}

export function RoomSessionViews({ room, ringStyle = 'default', duoWith = '' }) {
  const shared = {
    session: room.session, participants: room.participants, phase: room.phase.phase, round: room.phase.round,
    leftMs: room.phase.leftMs, paused: room.paused, isHost: room.isHost,
    onStart: room.start, onPause: room.pause, onResume: room.resume, onExit: room.closeFullscreen,
  };
  return (
    <>
      <AnimatePresence>
        {room.asking && <NewSessionModal duoWith={duoWith} onClose={room.closeAsk} onCreate={room.create} />}
      </AnimatePresence>
      {room.overlay && room.view === 'focus' && (
        <SessionFocusView {...shared} phaseMs={room.phase.phaseMs} onSwitchView={() => room.switchView('classic')} />
      )}
      <AnimatePresence>
        {room.overlay && room.view === 'classic' && (
          <SessionFullscreen {...shared} remainingPct={remaining(room)} ringStyle={ringStyle} myFocusMs={room.myFocusMs}
            onSkip={room.skip} onEnd={room.end} onSwitchView={() => room.switchView('focus')} />
        )}
      </AnimatePresence>
    </>
  );
}
