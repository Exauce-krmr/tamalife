{{-- The door of a room back to the bedroom (right of the back wall). $room = id of the room (hook: #door-{room}); $dx = how far it is
     moved to the right in that room (the kitchen: its oven is close), also known by resources/js/house/rooms.js (DOOR_X).
     A real opening of the house, wide enough for the pet: an arched doorway (inner opening 136 x 254 units), a wooden casing and its
     moulding, a threshold, a small mat, and TWO glazed leaves that turn on their hinges (resources/js/house/doors.js).
     Behind the leaves: a dim CORRIDOR in perspective (walls, floor, ceiling) with the lit doorway of the bedroom far away at its end.
     The bars of the windows are clipped to their glass (they never run over the wood). A sign above says where it leads. --}}
{!! svg('house/door', ['room' => $room, 'dx' => $dx ?? 0]) !!}
