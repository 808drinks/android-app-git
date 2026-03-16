import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TextInput, Button, Alert, Linking, Switch, ScrollView, TouchableOpacity, Modal } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { requestWidgetUpdate, WidgetPreview } from 'react-native-android-widget';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import { updateWidget } from './WidgetTaskHandler';
import { Widget } from './Widget';
import * as IntentLauncher from 'expo-intent-launcher';

function getDefaultThreshold(branchName: string) {
    if (['홍대점', '홍대2호점', '망원점', '부평점'].includes(branchName)) return 30;
    if (['연남점', '연남2호점'].includes(branchName)) return 20;
    if (branchName === '연남점 카페') return 15;
    if (branchName === '연남점 사무실') return 10;
    return 20; // default
}

export default function App() {
    const [projectIds, setProjectIds] = useState(['', '', '']);
    const [currentSlot, setCurrentSlot] = useState(0);
    const [fontSize, setFontSize] = useState(10);
    const [alarmSound, setAlarmSound] = useState(true);
    const [alarmVibrate, setAlarmVibrate] = useState(true);
    const [thresholdsStr, setThresholdsStr] = useState('{}');
    const [previewData, setPreviewData] = useState(null as any);
    const [notice, setNotice] = useState('');
    const [thresholdsObj, setThresholdsObj] = useState({} as Record<string, number>);
    const [settingsVisible, setSettingsVisible] = useState(false);

    const testPushAlarm = async () => {
        Alert.alert('알림', '테스트 푸쉬 알람을 1초 뒤에 발생시킵니다.');
        await Notifications.scheduleNotificationAsync({
            content: {
                title: "테스트 푸쉬 알람",
                body: "띵~ 알람과 진동이 정상적으로 작동합니다.",
                sound: alarmSound ? 'ding.wav' : false,
                vibrate: alarmVibrate ? [0, 250, 250, 250] : undefined,
            },
            trigger: {
                seconds: 1,
                channelId: 'daymood-alarms'
            }
        });

        if (alarmSound) {
            setTimeout(() => {
                Speech.speak("테스트 알람입니다. 오류 안내 메세지가 이렇게 재생됩니다.", { language: 'ko-KR' });
            }, 1500);
        }
    };

    useEffect(() => {
        try {
            setThresholdsObj(JSON.parse(thresholdsStr || '{}'));
        } catch (e) {
            setThresholdsObj({});
        }
    }, [thresholdsStr]);

    const updateThreshold = (branchName: string, value: number) => {
        const newObj = { ...thresholdsObj, [branchName]: value };
        setThresholdsObj(newObj);
        setThresholdsStr(JSON.stringify(newObj));
    };

    useEffect(() => {
        async function checkInitialNotice() {
            const prompted = await SecureStore.getItemAsync('initialNoticeShown');
            if (!prompted) {
                Alert.alert(
                    '위젯 사용 안내',
                    '위젯은 30분마다 자동 업데이트 되며, 새로고침 버튼을 통해 최신 정보를 볼 수 있습니다. 다만 기계 오류나 용지부족 알람은 실시간으로 연동됩니다!',
                    [
                        { text: '확인', onPress: () => SecureStore.setItemAsync('initialNoticeShown', 'true') }
                    ]
                );
            }
        }
        checkInitialNotice();
    }, []);

    useEffect(() => {
        async function loadData() {
            // Load slots
            const idsStr = await SecureStore.getItemAsync('projectIds');
            let loadedIds = ['', '', ''];
            if (idsStr) loadedIds = JSON.parse(idsStr);
            else {
                // Fallback migration from 1.0.0
                const oldId = await SecureStore.getItemAsync('projectId');
                if (oldId) loadedIds = [oldId, '', ''];
            }
            setProjectIds(loadedIds);

            // Load settings
            const fsStr = await SecureStore.getItemAsync('fontSize');
            if (fsStr) setFontSize(parseInt(fsStr, 10));

            const asStr = await SecureStore.getItemAsync('alarmSound');
            if (asStr) setAlarmSound(asStr === 'true');

            const avStr = await SecureStore.getItemAsync('alarmVibrate');
            if (avStr) setAlarmVibrate(avStr === 'true');

            const thStr = await SecureStore.getItemAsync('thresholds');
            if (thStr) setThresholdsStr(thStr);

            // Fetch Global Notice
            try {
                const res = await fetch('https://daymood-official.vercel.app/api/app-config');
                const conf = await res.json();
                if (conf && conf.notice) setNotice(conf.notice);
            } catch (e) { }

            setup(loadedIds);
        }

        async function setup(storedProjects: string[]) {
            const { status } = await Notifications.requestPermissionsAsync();
            if (status !== 'granted') {
                console.log('Notification permissions rejected');
                return;
            }

            try {
                // Register token with Daymood Server
                // Note: project ID is needed in Expo 50+ when not using EAS build context directly or to match the EAS project ID
                const pushToken = (await Notifications.getExpoPushTokenAsync({
                    projectId: 'a1ba141c-4c9f-452f-a18c-09e40029cd12'
                })).data;

                await fetch('https://daymood-official.vercel.app/api/widget-token', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ pushToken, projectIds: storedProjects })
                });
                console.log("Push token registered successfully:", pushToken);
            } catch (e) {
                console.error("Error registering push token:", e);
            }
        }

        loadData();
    }, []);

    // Load Preview
    useEffect(() => {
        const id = projectIds[currentSlot];
        if (!id) {
            setPreviewData(null);
            return;
        }
        fetch(`https://daymood-official.vercel.app/mono/${id}/json`)
            .then(res => res.json())
            .then(data => {
                if (!data.error) setPreviewData(data);
                else setPreviewData(null);
            })
            .catch(() => setPreviewData(null));
    }, [projectIds, currentSlot]);

    const updateSlotId = (text: string) => {
        const newIds = [...projectIds];
        newIds[currentSlot] = text;
        setProjectIds(newIds);
    };

    const saveConfig = async () => {
        try {
            JSON.parse(thresholdsStr);
        } catch (e) {
            Alert.alert('에러', '용지 부족 기준 JSON 양식이 잘못되었습니다.');
            return;
        }

        await SecureStore.setItemAsync('projectIds', JSON.stringify(projectIds));
        await SecureStore.setItemAsync('fontSize', fontSize.toString());
        await SecureStore.setItemAsync('alarmSound', alarmSound ? 'true' : 'false');
        await SecureStore.setItemAsync('alarmVibrate', alarmVibrate ? 'true' : 'false');
        await SecureStore.setItemAsync('thresholds', thresholdsStr);

        Alert.alert('저장 완료', '설정이 저장되고 위젯 동기화가 시작됩니다.');
        await updateWidget();
    };

    return (
        <ScrollView style={styles.container} contentContainerStyle={{ paddingVertical: 40 }}>
            {notice ? <Text style={styles.noticeText}>📢 공지: {notice}</Text> : null}

            <Text style={styles.title}>모노 체크봇 v1.1.0</Text>
            <Text style={styles.warningText}>절전 모드시 위젯 업데이트 안됩니다</Text>

            <View style={styles.slotContainer}>
                {[0, 1, 2].map(slot => (
                    <TouchableOpacity
                        key={slot}
                        style={[styles.slotBtn, currentSlot === slot ? styles.slotActive : null]}
                        onPress={() => setCurrentSlot(slot)}
                    >
                        <Text style={[styles.slotText, currentSlot === slot ? styles.slotTextActive : null]}>위젯 {slot + 1}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <Text style={styles.label}>위젯 {currentSlot + 1} 프로젝트 ID</Text>
            <TextInput
                style={styles.input}
                value={projectIds[currentSlot]}
                onChangeText={updateSlotId}
                placeholder="Daymood ID 입력"
                autoCapitalize="none"
            />

            <View style={styles.dashContainer}>
                <Text style={styles.desc}>현재 슬롯 저장된 ID: {projectIds[currentSlot] || '(없음)'}</Text>
                {projectIds[currentSlot] ? (
                    <TouchableOpacity style={styles.linkBtn} onPress={() => Linking.openURL(`https://daymood-official.vercel.app/mono/${projectIds[currentSlot]}`)}>
                        <Text style={styles.linkText}>웹에서 열기</Text>
                    </TouchableOpacity>
                ) : null}
            </View>

            <View style={styles.row}>
                <Text style={styles.label}>글씨 크기 (현재: {fontSize})</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity style={styles.sizeBtn} onPress={() => setFontSize(Math.max(3, fontSize - 1))}><Text style={styles.sizeText}>-</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.sizeBtn} onPress={() => setFontSize(Math.min(25, fontSize + 1))}><Text style={styles.sizeText}>+</Text></TouchableOpacity>
                </View>
            </View>

            <View style={styles.row}>
                <Text style={styles.label}>푸시 알림 소리</Text>
                <Switch value={alarmSound} onValueChange={setAlarmSound} />
            </View>
            <View style={styles.row}>
                <Text style={styles.label}>푸시 알림 진동</Text>
                <Switch value={alarmVibrate} onValueChange={setAlarmVibrate} />
            </View>

            <Text style={styles.label}>지점별 용지 부족 알람 기준</Text>
            <Text style={styles.desc}>용지부족 알람 사용자 설정 가능합니다. (대시보드 기준값과 별개로 작동)</Text>
            {previewData && previewData.branches ? (
                previewData.branches.map((b: any) => {
                    const currentVal = thresholdsObj[b.name] !== undefined ? thresholdsObj[b.name] : getDefaultThreshold(b.name);
                    const dashboardVal = (previewData.paperAlarmThreshold && previewData.paperAlarmThreshold[b.name]) ?? 50;

                    return (
                        <View key={b.name} style={styles.branchThresholdRow}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.branchThresholdName}>{b.name}</Text>
                                <Text style={styles.dashboardThresholdInfo}>대시보드 기준: {dashboardVal}장</Text>
                            </View>
                            <View style={styles.branchThresholdControls}>
                                <TouchableOpacity style={styles.threshBtn} onPress={() => updateThreshold(b.name, Math.max(0, currentVal - 1))}>
                                    <Text style={styles.threshBtnText}>-</Text>
                                </TouchableOpacity>
                                <TextInput
                                    style={styles.threshInput}
                                    keyboardType="numeric"
                                    value={currentVal.toString()}
                                    onChangeText={(t: string) => {
                                        const num = parseInt(t, 10);
                                        if (!isNaN(num)) updateThreshold(b.name, num);
                                    }}
                                />
                                <TouchableOpacity style={styles.threshBtn} onPress={() => updateThreshold(b.name, currentVal + 1)}>
                                    <Text style={styles.threshBtnText}>+</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    );
                })
            ) : (
                <Text style={styles.desc}>프로젝트 ID를 저장하고 데이터를 불러오면 설정할 수 있습니다.</Text>
            )}

            <View style={styles.btn}>
                <TouchableOpacity style={styles.saveBtn} onPress={saveConfig}>
                    <Text style={styles.saveText}>설정 저장 및 위젯 동기화</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.previewContainer}>
                <Text style={styles.label}>위젯 미리보기 (가로/세로 스크롤 가능)</Text>
                {previewData && previewData.branches ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: '100%' }}>
                        <View pointerEvents="none" style={{ marginTop: 10, paddingRight: 20 }}>
                            <WidgetPreview
                                renderWidget={() => <Widget branches={previewData.branches} hasError={false} updatedAt={previewData.updatedAt} fontSize={fontSize} />}
                                width={600}
                                height={400}
                            />
                        </View>
                    </ScrollView>
                ) : (
                    <Text style={styles.desc}>ID를 입력하고 저장하면 미리보기가 표시됩니다.</Text>
                )}
            </View>

            <TouchableOpacity style={styles.settingsBtn} onPress={() => setSettingsVisible(true)}>
                <Text style={styles.settingsBtnText}>⚙️ 설정</Text>
            </TouchableOpacity>

            <Text style={styles.footer}>제작자 : 여명 808</Text>

            <Modal visible={settingsVisible} animationType="slide" transparent={true}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>설정 메뉴</Text>
                        <TouchableOpacity style={styles.testAlarmBtn} onPress={testPushAlarm}>
                            <Text style={styles.testAlarmText}>🛎️ 테스트 푸쉬 알람</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.closeModalBtn} onPress={() => setSettingsVisible(false)}>
                            <Text style={styles.closeModalText}>닫기</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#fff', paddingHorizontal: 24 },
    noticeText: { backgroundColor: '#ffe4e1', color: '#d32f2f', padding: 12, borderRadius: 8, marginBottom: 16, fontWeight: 'bold' },
    warningText: { fontSize: 13, color: '#f44336', textAlign: 'center', marginTop: -16, marginBottom: 16, fontWeight: '500' },
    title: { fontSize: 24, fontWeight: 'bold', marginBottom: 24, textAlign: 'center' },
    slotContainer: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 20 },
    slotBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#eee' },
    slotActive: { backgroundColor: '#333' },
    slotText: { color: '#666', fontWeight: 'bold' },
    slotTextActive: { color: '#fff' },
    label: { fontSize: 16, fontWeight: 'bold', marginBottom: 8, marginTop: 16 },
    desc: { fontSize: 12, color: '#666', marginBottom: 8 },
    input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, fontSize: 16, marginBottom: 8 },
    dashContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
    linkBtn: { backgroundColor: '#e3f2fd', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8 },
    linkText: { color: '#1976d2', fontWeight: 'bold', fontSize: 12 },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 8 },
    sizeBtn: { width: 36, height: 36, backgroundColor: '#f0f0f0', borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    sizeText: { fontSize: 18, fontWeight: 'bold', color: '#333' },
    btn: { marginTop: 24, marginBottom: 40 },
    saveBtn: { backgroundColor: '#000', padding: 16, borderRadius: 12, alignItems: 'center' },
    saveText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
    previewContainer: { padding: 16, backgroundColor: '#f0f0f0', borderRadius: 12, alignItems: 'center' },
    footer: { marginTop: 40, textAlign: 'center', fontSize: 12, color: '#aaa', fontWeight: 'bold' },
    branchThresholdRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f9f9f9', padding: 12, borderRadius: 8, marginBottom: 8 },
    branchThresholdName: { fontWeight: 'bold', fontSize: 14, color: '#333' },
    dashboardThresholdInfo: { fontSize: 11, color: '#888', marginTop: 2 },
    branchThresholdControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    threshBtn: { width: 32, height: 32, backgroundColor: '#e0e0e0', borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    threshBtnText: { fontSize: 18, fontWeight: 'bold', color: '#555', marginTop: -2 },
    threshInput: { width: 50, textAlign: 'center', fontSize: 16, fontWeight: 'bold', borderBottomWidth: 1, borderBottomColor: '#ccc', paddingVertical: 4 },
    settingsBtn: { marginTop: 20, alignSelf: 'center', padding: 12, backgroundColor: '#eee', borderRadius: 8 },
    settingsBtnText: { fontSize: 16, fontWeight: 'bold', color: '#333' },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
    modalContent: { width: '80%', backgroundColor: '#fff', borderRadius: 12, padding: 24, alignItems: 'center' },
    modalTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 20 },
    testAlarmBtn: { backgroundColor: '#4CAF50', padding: 16, borderRadius: 8, width: '100%', alignItems: 'center', marginBottom: 16 },
    testAlarmText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
    closeModalBtn: { backgroundColor: '#ccc', padding: 12, borderRadius: 8, width: '100%', alignItems: 'center' },
    closeModalText: { color: '#333', fontSize: 16, fontWeight: 'bold' }
});
