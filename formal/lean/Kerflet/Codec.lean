namespace Kerflet.Codec

-- Boolean codec: stored as integer 0 or 1.

/-- Encode a boolean as the integer SQLite stores. -/
def encodeBool (b : Bool) : Int :=
  if b then 1 else 0

/-- Decode a stored boolean integer. Anything other than 0 or 1 is rejected. -/
def decodeBool (i : Int) : Option Bool :=
  if i = 0 then some false
  else if i = 1 then some true
  else none

theorem decodeBool_encodeBool (b : Bool) : decodeBool (encodeBool b) = some b := by
  cases b <;> decide

/-- For every integer the decoder accepts, re-encoding the decoded boolean
returns the original integer. -/
theorem decodeBool_encodeBool_inv {i : Int} {b : Bool}
    (h : decodeBool i = some b) : encodeBool b = i := by
  unfold decodeBool at h
  split at h
  · rename_i h0
    have hb : b = false := by
      injection h with h'
      exact h'.symm
    subst hb
    exact h0.symm
  · rename_i h0
    split at h
    · rename_i h1
      have hb : b = true := by
        injection h with h'
        exact h'.symm
      subst hb
      exact h1.symm
    · simp at h

/-- The decoder rejects any integer that is neither 0 nor 1. -/
theorem decodeBool_rejects_other {i : Int} (h0 : i ≠ 0) (h1 : i ≠ 1) :
    decodeBool i = none := by
  simp [decodeBool, h0, h1]

theorem decodeBool_rejects_two : decodeBool 2 = none := by
  decide

-- Timestamp codec: stored as integer milliseconds since the Unix epoch.

def minTime : Int := -8640000000000000
def maxTime : Int := 8640000000000000

/-- Whether integer milliseconds fall inside the valid JavaScript `Date`
range, endpoints included. -/
def inTimeRange (i : Int) : Bool :=
  decide (minTime ≤ i ∧ i ≤ maxTime)

/-- Encoding a timestamp is the identity on integer milliseconds; the range
is enforced by the decoder and by the guard `inTimeRange` at write time. -/
def encodeTime (ms : Int) : Int := ms

/-- Decode stored milliseconds. Integers outside the valid range are
rejected. -/
def decodeTime (i : Int) : Option Int :=
  if inTimeRange i then some i else none

/-- Every write inside the valid range round-trips through the decoder. -/
theorem decodeTime_encodeTime {ms : Int} (h : inTimeRange ms = true) :
    decodeTime (encodeTime ms) = some ms := by
  simp [decodeTime, encodeTime, h]

/-- For every integer the timestamp decoder accepts, re-encoding the decoded
milliseconds returns the original integer. -/
theorem decodeTime_encodeTime_inv {i ms : Int} (h : decodeTime i = some ms) :
    encodeTime ms = i := by
  unfold decodeTime at h
  split at h
  · rename_i hrange
    unfold encodeTime
    exact (Option.some.inj h).symm
  · simp at h

/-- The maximum valid timestamp is accepted. -/
theorem decodeTime_accepts_max : decodeTime maxTime = some maxTime := by
  decide

/-- One millisecond above the valid maximum is rejected. -/
theorem decodeTime_rejects_above_max : decodeTime (maxTime + 1) = none := by
  decide

/-- One millisecond below the valid minimum is rejected. -/
theorem decodeTime_rejects_below_min : decodeTime (minTime - 1) = none := by
  decide

/-- Every integer above the valid maximum is rejected. -/
theorem decodeTime_rejects_above_max_general {i : Int} (h : maxTime < i) :
    decodeTime i = none := by
  have hP : ¬ (minTime ≤ i ∧ i ≤ maxTime) := by
    unfold minTime maxTime at *
    omega
  have hd : inTimeRange i = false := by
    unfold inTimeRange
    simp [hP]
  simp [decodeTime, hd]

/-- Every integer below the valid minimum is rejected. -/
theorem decodeTime_rejects_below_min_general {i : Int} (h : i < minTime) :
    decodeTime i = none := by
  have hP : ¬ (minTime ≤ i ∧ i ≤ maxTime) := by
    unfold minTime maxTime at *
    omega
  have hd : inTimeRange i = false := by
    unfold inTimeRange
    simp [hP]
  simp [decodeTime, hd]

end Kerflet.Codec
