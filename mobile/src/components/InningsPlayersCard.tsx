import { StyleSheet, Text, View } from 'react-native';
import type { ScoreboardInnings } from '../types/api';
import { colors, ui } from '../theme/theme';
type Player = ScoreboardInnings['players'][number] | undefined;

export default function InningsPlayersCard({ striker, nonStriker, bowler, previousBowler, bowlerChangeRequired }: { striker: Player; nonStriker: Player; bowler: Player; previousBowler: Player; bowlerChangeRequired: boolean }) {
  const shownBowler = bowler ?? previousBowler;
  return <View style={styles.card}>
    <View style={styles.header}><Text style={styles.label}>Batters</Text><Text style={styles.label}>R / B</Text></View>
    {[striker, nonStriker].map((player,index)=><View key={index} style={[styles.row,index===0&&styles.activeRow]}>
      <View style={[styles.avatar,index===0&&styles.activeAvatar]}><Text style={styles.initial}>{player?.playerName.trim().slice(0,1).toUpperCase() ?? '–'}</Text></View>
      <Text numberOfLines={1} style={styles.name}>{player?.playerName ?? 'Batter needed'}</Text>{index===0 && player ? <View style={styles.strikePill}><Text style={styles.strikeText}>On strike</Text></View> : null}
      <Text style={styles.figures}>{player?.runs ?? 0}<Text style={styles.balls}> / {player?.ballsFaced ?? 0}</Text></Text>
    </View>)}
    <View style={styles.bowler}>
      <View style={{flex:1}}><Text style={styles.label}>{bowlerChangeRequired?'Next bowler needed':'Bowler'}</Text><Text numberOfLines={1} style={styles.bowlerName}>{shownBowler?.playerName ?? '–'}</Text></View>
      {shownBowler?<Text style={styles.bowlerStats}>{shownBowler.wicketsTaken}/{shownBowler.runsConceded} <Text style={styles.balls}>({Math.floor(shownBowler.ballsBowled/6)}.{shownBowler.ballsBowled%6})</Text></Text>:null}
    </View>
  </View>;
}
const styles=StyleSheet.create({
  card:{...ui.card,padding:9,marginBottom:6,borderRadius:16},
  header:{flexDirection:'row',justifyContent:'space-between',paddingHorizontal:5,marginBottom:4},
  label:{color:colors.muted,fontSize:11,fontWeight:'700'},
  row:{flexDirection:'row',alignItems:'center',gap:6,padding:5,minHeight:36,borderRadius:10},
  activeRow:{backgroundColor:'#EBF5E8'},avatar:{width:26,height:26,borderRadius:9,backgroundColor:colors.subtle,alignItems:'center',justifyContent:'center'},
  activeAvatar:{backgroundColor:colors.lime},initial:{color:colors.ink,fontSize:12,fontWeight:'800'},
  name:{flex:1,fontSize:14,fontWeight:'700',color:colors.ink},
  strikePill:{backgroundColor:colors.field,borderRadius:12,paddingVertical:3,paddingHorizontal:5},strikeText:{fontSize:9,color:colors.green,fontWeight:'700'},
  figures:{fontSize:17,fontWeight:'800',fontVariant:['tabular-nums'],color:colors.ink},
  balls:{fontSize:12,fontWeight:'500',color:colors.muted},bowler:{borderTopWidth:1,borderColor:colors.line,marginTop:4,paddingHorizontal:5,paddingTop:6,flexDirection:'row',alignItems:'center',gap:8},
  bowlerName:{color:colors.ink,fontSize:13,fontWeight:'700',marginTop:2},bowlerStats:{color:colors.ink,fontSize:15,fontWeight:'800',fontVariant:['tabular-nums']},
});
