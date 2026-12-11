import { MERCENARY_CONTRACT_MS, MERCENARY_TYPES, mercenaryRow, type Character, type MercenaryType } from '@ro-idle/game-core'
import { useState } from 'react'
import { StyleSheet, Switch, View } from 'react-native'
import { durationText } from '../../store/away.ts'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { SkillIcon } from '../../ui/SkillIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors, minTouch } from '../../ui/theme.ts'
import { FactLine } from '../storage/refine-parts.tsx'
import { ChoiceRow } from './ChoiceRow.tsx'
import { gradeText, loyaltyText, mercenarySkillLines, mercenarySkillsText, stopText } from './companion-view.ts'
import { useNotice } from './notice.tsx'

const GRADES = Array.from({ length: 10 }, (_, index) => ({ key: index + 1, label: String(index + 1) }))
const TYPES = MERCENARY_TYPES.map((type) => ({ key: type, label: type }))

/**
 * Mercenary (stage 6 Task 6): the one under contract — HP, SP, time left, kills, whether it renews itself, its skills
 * (read only: it knows them at its row's level and uses them in fights by itself) — with Dismiss; the guild loyalty;
 * and the hire picker (type, grade, renew) that shows what a grade asks and the skills it hires. The engine
 * refuses a hire the character cannot make (base level, zeny, loyalty) and its words show on the message line.
 */
export function MercenaryWindow({ character }: { character: Character }) {
  const { send } = useNotice()
  const data = useGame((store) => store.data)
  const clockMs = useGame((store) => Math.floor(store.state.clockMs / 1000) * 1000)
  const [type, setType] = useState<MercenaryType>(character.mercenaryOrder?.type ?? 'Archer')
  const [grade, setGrade] = useState(character.mercenaryOrder?.grade ?? 1)
  const [autoRenew, setAutoRenew] = useState(character.mercenaryOrder?.autoRenew ?? true)
  const [asking, setAsking] = useState(false)
  const merc = character.mercenary ?? null
  const order = character.mercenaryOrder ?? null
  const row = merc === null ? undefined : data.mercenary(merc.mercId)
  const offer = gradeText(data, type, grade)
  const skills = merc === null ? [] : mercenarySkillLines(data, merc.mercId)
  const offered = mercenaryRow(data, type, grade)
  const stop = stopText(order?.upkeepStopped ?? null)

  return (
    <Window title="Mercenary">
      {merc !== null ? (
        <View testID="mercenary">
          <Text kind="heading">{row === undefined ? `Mercenary ${merc.mercId}` : `${row.name} (level ${row.level})`}</Text>
          <FactLine label="HP" value={row === undefined ? String(merc.hp) : `${merc.hp} / ${row.hp}`} />
          <FactLine label="SP" value={row === undefined ? String(merc.sp) : `${merc.sp} / ${row.sp}`} />
          <FactLine label="Contract" value={`${durationText(Math.max(0, merc.contractEndsAtMs - clockMs))} left`} />
          <FactLine label="Kills" value={String(merc.kills)} />
          <FactLine label="Renews itself" value={order?.autoRenew === true ? 'yes, at the end of each contract' : 'no'} />
          {skills.length > 0 ? (
            <>
              <Text kind="heading" style={{ marginTop: 10 }}>
                Skills
              </Text>
              <Text kind="small" tone="muted">
                It uses them in fights by itself.
              </Text>
              {skills.map((line, index) => (
                <View key={line.skillId} style={[styles.row, index < skills.length - 1 && styles.line, line.note !== null && { opacity: 0.55 }]} testID={`mercenary-skill-${line.skillId}`}>
                  <SkillIcon aegisName={line.aegisName} name={line.name} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text kind="heading" numberOfLines={2}>
                      {line.name}
                    </Text>
                    {line.note !== null ? (
                      <Text kind="small" tone="muted">
                        {line.note}
                      </Text>
                    ) : null}
                  </View>
                  <Text kind="number">{`Level ${line.level}`}</Text>
                </View>
              ))}
            </>
          ) : null}
        </View>
      ) : order !== null ? (
        <View testID="mercenary-order">
          <Text kind="heading">{`Waiting to hire a grade ${order.grade} ${order.type}`}</Text>
          {order.retryAtMs !== null ? (
            <Text kind="small" tone="muted">{`Next try in ${durationText(Math.max(0, order.retryAtMs - clockMs))}.`}</Text>
          ) : null}
        </View>
      ) : (
        <Text tone="muted">{`${character.name} has no mercenary.`}</Text>
      )}
      {stop !== null ? (
        <Text kind="small" tone="bad">
          {stop}
        </Text>
      ) : null}
      {merc !== null || order !== null ? (
        <Button label={merc !== null ? 'Dismiss' : 'Drop the order'} onPress={() => setAsking(true)} style={{ marginTop: 6 }} testID="mercenary-dismiss" />
      ) : null}
      <FactLine label="Guild loyalty" value={loyaltyText(character.mercenaryLoyalty)} />

      {merc === null ? (
        <View style={{ marginTop: 8 }}>
          <Text kind="label" tone="muted" style={{ marginBottom: 4 }}>
            {`Hire (${durationText(MERCENARY_CONTRACT_MS)} contract)`}
          </Text>
          <ChoiceRow title="Type" options={TYPES} value={type} onChange={setType} />
          <ChoiceRow title="Grade" options={GRADES} value={grade} onChange={setGrade} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: minTouch }}>
            <View style={{ flex: 1 }}>
              <Text kind="heading">Renew by itself</Text>
              <Text kind="small" tone="muted">
                Hired again the moment each contract ends.
              </Text>
            </View>
            <Switch value={autoRenew} onValueChange={setAutoRenew} accessibilityLabel="Renew by itself" trackColor={{ false: colors.switchTrackOff, true: colors.accent }} />
          </View>
          <Text kind="small">{offer.hires}</Text>
          {offered !== undefined && offered.skills.length > 0 ? (
            <View testID="mercenary-offer-skills">
              <Text kind="small" tone="muted">
                {`Skills: ${mercenarySkillsText(data, offered.id)}`}
              </Text>
            </View>
          ) : null}
          <Text kind="small" tone="muted">
            {offer.needs}
          </Text>
          <Button label={`Hire grade ${grade} ${type}`} onPress={() => send({ kind: 'hireMercenary', characterId: character.id, type, grade, autoRenew })} style={{ marginTop: 6 }} testID="mercenary-hire" />
        </View>
      ) : null}

      <Popup
        visible={asking}
        title={merc !== null ? 'Dismiss the mercenary?' : 'Drop the order?'}
        onRequestClose={() => setAsking(false)}
        buttons={[
          { label: 'Cancel', onPress: () => setAsking(false) },
          {
            label: merc !== null ? 'Yes, dismiss' : 'Yes, drop',
            onPress: () => {
              setAsking(false)
              send({ kind: 'dismissMercenary', characterId: character.id })
            }
          }
        ]}
      >
        <Text>{merc !== null ? 'It leaves now and is not hired again. Loyalty does not change.' : 'No mercenary will be hired for this character.'}</Text>
      </Popup>
    </Window>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingVertical: 4 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line }
})
