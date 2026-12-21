import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, ui } from "../theme/theme";
import type { MatchDetails } from "../types/api";
import { analyzeInnings } from "../cricket/matchAnalysis";
import ScoringChoices from "./ScoringChoices";
import WagonWheel from "./WagonWheel";

const inningsColors = [colors.green, "#43559E"];
const height = 160;

export default function MatchAnalysis({ match }: { match: MatchDetails }) {
  const [width, setWidth] = useState(280);
  const [selectedInnings, setSelectedInnings] = useState(match.innings[0]?.id);
  const [batter, setBatter] = useState("");
  const analyses = match.innings.map((innings) => ({
    innings,
    ...analyzeInnings(innings),
  }));
  const current =
    analyses.find((item) => item.innings.id === selectedInnings) ?? analyses[0];
  if (!current)
    return (
      <Text style={ui.subtitle}>Analysis will appear once scoring starts.</Text>
    );
  const maxBalls = Math.max(
    6,
    ...analyses.map((item) => item.progression.at(-1)!.balls),
  );
  const maxRuns = Math.max(
    1,
    ...analyses.map((item) => item.progression.at(-1)!.runs),
  );
  const overCount = Math.max(
    0,
    ...match.innings.map((inning) => inning.scorecard.overs.length),
  );
  const maxOverRuns = Math.max(
    1,
    ...match.innings.flatMap((inning) =>
      inning.scorecard.overs.map((over) => over.runs),
    ),
  );
  const batsmen = [...new Set(current.matchups.map((row) => row.batter))];
  const rows = current.matchups.filter(
    (row) => !batter || row.batter === batter,
  );
  const distribution = Object.entries(current.distribution);
  return (
    <>
      <View style={ui.card}>
        <Text style={styles.heading}>Score progression</Text>
        <View style={styles.legend}>
          {analyses.map((item, index) => (
            <View key={item.innings.id} style={styles.legendItem}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: inningsColors[index] },
                ]}
              />
              <Text style={styles.caption}>{item.innings.battingTeamName}</Text>
            </View>
          ))}
        </View>
        <View style={styles.graphRow}>
          <View style={styles.axis}>
            <Text style={styles.caption}>{maxRuns}</Text>
            <Text style={styles.caption}>{Math.round(maxRuns / 2)}</Text>
            <Text style={styles.caption}>0</Text>
          </View>
          <View
            onLayout={(event) =>
              setWidth(Math.max(1, event.nativeEvent.layout.width))
            }
            style={styles.graph}
            accessible
            accessibilityLabel={analyses
              .map(
                (item) =>
                  item.innings.battingTeamName +
                  " " +
                  item.innings.runs +
                  " runs",
              )
              .join(", ")}
          >
            {[0, height / 2, height].map((y) => (
              <View key={y} style={[styles.gridline, { top: y }]} />
            ))}
            {analyses.map((item, index) =>
              item.progression.slice(1).map((point, i) => {
                const previous = item.progression[i];
                const x1 = (previous.balls / maxBalls) * width,
                  x2 = (point.balls / maxBalls) * width;
                const y1 = height - (previous.runs / maxRuns) * height,
                  y2 = height - (point.runs / maxRuns) * height;
                const length = Math.hypot(x2 - x1, y2 - y1);
                const angle = Math.atan2(y2 - y1, x2 - x1);
                return (
                  <View
                    key={item.innings.id + ":" + i}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  >
                    {length > 0 ? (
                      <View
                        style={{
                          position: "absolute",
                          width: length,
                          height: 2,
                          backgroundColor: inningsColors[index],
                          left: (x1 + x2 - length) / 2,
                          top: (y1 + y2) / 2 - 1,
                          transform: [{ rotate: angle + "rad" }],
                        }}
                      />
                    ) : null}
                    {point.wickets > previous.wickets ? (
                      <View
                        style={{
                          position: "absolute",
                          left: x2 - 3,
                          top: y2 - 3,
                          height: 6,
                          width: 6,
                          borderRadius: 3,
                          backgroundColor: colors.error,
                        }}
                      />
                    ) : null}
                  </View>
                );
              }),
            )}
          </View>
        </View>
        <View style={styles.graphLabels}>
          <Text style={styles.caption}>0 overs</Text>
          <Text style={styles.caption}>
            {Math.floor(maxBalls / 6)}.{maxBalls % 6} overs
          </Text>
        </View>
        <Text style={styles.caption}>
          Red marks show wickets. Runs awarded separately appear at the innings
          total.
        </Text>
      </View>
      <View style={ui.card}>
        <Text style={styles.heading}>Runs per over</Text>
        {overCount ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.overChart}>
              {Array.from({ length: overCount }, (_, index) => (
                <View key={index} style={styles.overGroup}>
                  <View style={styles.overBars}>
                    {match.innings.map((innings, side) => {
                      const over = innings.scorecard.overs[index];
                      return over ? (
                        <View
                          key={innings.id}
                          style={styles.barColumn}
                          accessible
                          accessibilityLabel={
                            innings.battingTeamName +
                            ", over " +
                            over.over +
                            ", " +
                            over.runs +
                            " runs, " +
                            over.wickets +
                            " wickets"
                          }
                        >
                          <Text style={styles.barLabel}>{over.runs}</Text>
                          <View
                            style={{
                              width: 19,
                              height: Math.max(
                                2,
                                (over.runs / maxOverRuns) * 85,
                              ),
                              borderRadius: 3,
                              backgroundColor: inningsColors[side],
                            }}
                          />
                          <Text style={styles.wicket}>
                            {over.wickets ? over.wickets + "w" : " "}
                          </Text>
                        </View>
                      ) : null;
                    })}
                  </View>
                  <Text style={styles.caption}>{index + 1}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        ) : (
          <Text style={styles.caption}>No deliveries recorded.</Text>
        )}
      </View>
      <View style={ui.card}>
        <Text style={styles.heading}>Batting and matchups</Text>
        <ScoringChoices
          choices={analyses.map((item) => ({
            label: item.innings.battingTeamName,
            value: item.innings.id,
          }))}
          value={current.innings.id}
          onSelect={(id) => {
            setSelectedInnings(id);
            setBatter("");
          }}
        />
        <Text style={ui.fieldLabel}>Runs off the bat by delivery</Text>
        {distribution.map(([label, count]) => (
          <View style={styles.distribution} key={label}>
            <Text style={styles.distLabel}>
              {label === "dots"
                ? "0 off bat"
                : label === "fours"
                  ? "4 boundaries"
                  : label === "sixes"
                    ? "6 boundaries"
                    : label}
            </Text>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width:
                      Math.round(
                        (count /
                          Math.max(
                            1,
                            ...distribution.map(([, value]) => value),
                          )) *
                          100,
                      ) + "%",
                  },
                ]}
              />
            </View>
            <Text style={styles.number}>{count}</Text>
          </View>
        ))}
        <Text style={[ui.fieldLabel, { marginTop: 20 }]}>Filter by batter</Text>
        <ScoringChoices
          choices={[
            { label: "All", value: "" },
            ...batsmen.map((name) => ({ label: name, value: name })),
          ]}
          value={batter}
          onSelect={setBatter}
          compact
        />
        <Text style={ui.fieldLabel}>Wagon wheel</Text>
        <WagonWheel innings={current.innings} batter={batter} />
        <Text style={[ui.fieldLabel, { marginTop: 20 }]}>Batter vs bowler</Text>
        {rows.length ? (
          rows.map((row) => (
            <View
              key={JSON.stringify([row.batter, row.bowler])}
              style={styles.matchup}
            >
              <Text style={styles.name}>
                {row.batter} vs {row.bowler}
              </Text>
              <Text style={styles.caption}>
                {row.runs} runs | {row.balls} balls | {row.dots} scoreless off
                bat | {row.wickets} bowler wickets
              </Text>
              <Text style={styles.caption}>
                {row.fours} fours | {row.sixes} sixes | SR{" "}
                {row.balls ? ((row.runs * 100) / row.balls).toFixed(1) : "N/A"}
              </Text>
            </View>
          ))
        ) : (
          <Text style={styles.caption}>No batting deliveries recorded.</Text>
        )}
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  heading: {
    fontSize: 19,
    fontWeight: "800",
    color: colors.ink,
    marginBottom: 15,
  },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 16 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 9, height: 9, borderRadius: 4 },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  axis: { justifyContent: "space-between", width: 36, paddingRight: 5 },
  graphRow: { flexDirection: "row", marginVertical: 8 },
  graph: { flex: 1, height, marginRight: 6 },
  gridline: {
    position: "absolute",
    height: 1,
    width: "100%",
    backgroundColor: colors.line,
  },
  graphLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingLeft: 36,
    marginBottom: 12,
  },
  overChart: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingVertical: 10,
  },
  overGroup: { alignItems: "center", minWidth: 44 },
  overBars: { flexDirection: "row", alignItems: "flex-end", gap: 3 },
  barColumn: { alignItems: "center", gap: 2 },
  barLabel: { color: colors.ink, fontSize: 10, fontWeight: "700" },
  wicket: { color: colors.error, fontSize: 10 },
  distribution: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 5,
  },
  distLabel: { color: colors.ink, width: 85, fontSize: 12 },
  number: {
    color: colors.ink,
    fontWeight: "700",
    width: 30,
    textAlign: "right",
  },
  track: {
    flex: 1,
    height: 9,
    backgroundColor: colors.subtle,
    borderRadius: 4,
    overflow: "hidden",
  },
  fill: { height: 9, backgroundColor: colors.green },
  matchup: {
    borderBottomWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
  },
  name: { color: colors.ink, fontSize: 14, fontWeight: "700" },
});
