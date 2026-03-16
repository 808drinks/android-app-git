import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import { Widget } from './Widget';

Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
    }),
});

Notifications.setNotificationChannelAsync('daymood-alarms', {
    name: 'Daymood Alarms',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'ding.wav',
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#FF231F7C',
});

function getCustomThreshold(branchName: string, customMapping: any) {
    if (customMapping && customMapping[branchName]) return Number(customMapping[branchName]);
    if (['홍대점', '홍대2호점', '망원점', '부평점'].includes(branchName)) return 30;
    if (['연남점', '연남2호점'].includes(branchName)) return 20;
    if (branchName === '연남점 카페') return 15;
    if (branchName === '연남점 사무실') return 10;
    return 20; // default
}

export async function updateWidget(props?: any) {
    const projectIdsStr = await SecureStore.getItemAsync('projectIds');
    const projectIds = projectIdsStr ? JSON.parse(projectIdsStr) : ['', '', ''];
    let fontSizeStr = await SecureStore.getItemAsync('fontSize');
    let fontSize = fontSizeStr ? parseInt(fontSizeStr, 10) : 10;

    // Handle Font Resize Actions
    if (props?.widgetAction === '-FONT') {
        fontSize = Math.max(3, fontSize - 1);
        await SecureStore.setItemAsync('fontSize', fontSize.toString());
    } else if (props?.widgetAction === '+FONT') {
        fontSize = Math.min(25, fontSize + 1);
        await SecureStore.setItemAsync('fontSize', fontSize.toString());
    } else if (props?.widgetAction === 'GOTO_DASHBOARD') {
        const url = projectIds[0] ? `https://daymood-official.vercel.app/mono/${projectIds[0]}` : 'https://daymood-official.vercel.app';
        Linking.openURL(url);
    }

    const alarmSound = (await SecureStore.getItemAsync('alarmSound')) !== 'false';
    const alarmVibrate = (await SecureStore.getItemAsync('alarmVibrate')) !== 'false';
    const thresholdsStr = await SecureStore.getItemAsync('thresholds');
    const customThresholds = thresholdsStr ? JSON.parse(thresholdsStr) : {};

    const widgetNames = ['Daymood1', 'Daymood2', 'Daymood3'];

    for (let wIndex = 0; wIndex < 3; wIndex++) {
        const projectId = projectIds[wIndex];
        const wName = widgetNames[wIndex];

        if (!projectId) {
            requestWidgetUpdate({
                widgetName: wName,
                renderWidget: () => <Widget branches={[]} hasError={false} updatedAt="대기 중" statusText={`슬롯 ${wIndex + 1}: 앱을 열어 ID를 입력하세요`} fontSize={fontSize} />,
            });
            continue;
        }

        let isStale = false;
        let finalData: any = null;

        try {
            // Force refresh if the user pressed REFRESH button or resized font
            const forceRefresh = props?.widgetAction === 'REFRESH' || props?.widgetAction === '-FONT' || props?.widgetAction === '+FONT';
            const reqHeaders: HeadersInit = forceRefresh ? { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' } : { 'Cache-Control': 'no-cache' };
            const res = await fetch(`https://daymood-official.vercel.app/mono/${projectId}/json`, {
                headers: reqHeaders
            });
            const data = await res.json();

            if (!data || data.error) throw new Error("Fetch missing data structure");

            finalData = data;
            await SecureStore.setItemAsync(`lastData_${wIndex}`, JSON.stringify(data));
            await SecureStore.setItemAsync(`lastFetchTime_${wIndex}`, Date.now().toString());
        } catch (e) {
            console.error(`Network Error on Widget ${wIndex}, attempting to load cache`, e);
            const cached = await SecureStore.getItemAsync(`lastData_${wIndex}`);
            const lastTime = await SecureStore.getItemAsync(`lastFetchTime_${wIndex}`);

            if (cached && lastTime) {
                finalData = JSON.parse(cached);
                if (Date.now() - parseInt(lastTime, 10) > 300000) isStale = true;
            } else {
                requestWidgetUpdate({
                    widgetName: wName,
                    renderWidget: () => <Widget branches={[]} hasError={true} updatedAt="오프라인" statusText="통신 오류: 네트워크를 확인하세요" fontSize={fontSize} />,
                });
                continue;
            }
        }

        const branches = finalData.branches || [];
        if (branches.length === 0) {
            requestWidgetUpdate({
                widgetName: wName,
                renderWidget: () => <Widget branches={[]} hasError={false} updatedAt={finalData.updatedAt || ''} statusText="기기 연결 상태를 확인하세요 (데이터 없음)" isStale={isStale} fontSize={fontSize} projectName={finalData?.projectName} />,
            });
            continue;
        }

        // Evaluate thresholds and global error state
        const dashboardThresholds = finalData.paperAlarmThreshold || {};
        let branchHasAnyError = false;

        branches.forEach((b: any) => {
            const localThresh = getCustomThreshold(b.name, customThresholds);
            const dashThresh = dashboardThresholds[b.name] ?? 50;

            b.rooms.forEach((r: any) => {
                r.customErrorMsg = null;
                const paperNum = parseInt((r.paperLeft || '').replace(/[^0-9]/g, ''), 10);

                // Error status mapping
                if (r.hasError) {
                    branchHasAnyError = true;
                    r.customErrorMsg = r.errorMessage || '기계오류';
                }

                // Dual Threshold check (for UI display only here, logical alarm is handled below)
                r.isBelowThreshold = false;
                if (!isNaN(paperNum)) {
                    if (paperNum < localThresh || paperNum < dashThresh) {
                        r.isBelowThreshold = true;
                        branchHasAnyError = true;
                        if (!r.customErrorMsg) r.customErrorMsg = '용지부족';
                    }
                }
            });
        });

        // Trigger Notifications (Dual Threshold Logic)
        try {
            const prevStatesStr = await SecureStore.getItemAsync(`alarmHistory_${wIndex}`) || '{}';
            const alarmHistory = JSON.parse(prevStatesStr); // { roomKey: { dashAlerted: bool, localAlerted: bool } }

            for (const b of branches) {
                const localThresh = getCustomThreshold(b.name, customThresholds);
                const dashThresh = dashboardThresholds[b.name] ?? 50;

                for (const r of b.rooms) {
                    const key = `${b.name}_${r.room}`;
                    const paperNum = parseInt((r.paperLeft || '').replace(/[^0-9]/g, ''), 10);
                    
                    if (!alarmHistory[key]) alarmHistory[key] = { dashAlerted: false, localAlerted: false };
                    const history = alarmHistory[key];

                    let notifyReason = null;

                    // 1. 기계/네트워크 오류 즉시 알림 (중복 방지는 r.hasError 기반이 아니라 에러 메시지 변경 시)
                    if (r.hasError && r.customErrorMsg !== '용지부족') {
                        // 기존 로직 유지하되 네트워크 오류 텍스트 강화
                        const lastMsgKey = `lastMsg_${key}`;
                        const lastMsg = await SecureStore.getItemAsync(lastMsgKey);
                        if (lastMsg !== r.customErrorMsg) {
                            notifyReason = r.customErrorMsg;
                            await SecureStore.setItemAsync(lastMsgKey, r.customErrorMsg || '');
                        }
                    }

                    // 2. 이중 용지 부족 알람
                    if (!isNaN(paperNum)) {
                        // Dashboard Threshold check
                        if (paperNum < dashThresh && !history.dashAlerted) {
                            notifyReason = `용지부족 (대시보드 기준: ${dashThresh}장)`;
                            history.dashAlerted = true;
                        } else if (paperNum >= dashThresh + 10) {
                            history.dashAlerted = false; // Reset on refill
                        }

                        // Local Threshold check
                        if (paperNum < localThresh && !history.localAlerted) {
                            notifyReason = `용지부족 (사용자 설정 기준: ${localThresh}장)`;
                            history.localAlerted = true;
                        } else if (paperNum >= localThresh + 10) {
                            history.localAlerted = false; // Reset on refill
                        }
                    }

                    if (notifyReason) {
                        const alertTitle = `[${b.name} ${r.room}번방] 데이무드 알림`;
                        const alertBody = `현황: ${notifyReason} (남은용지: ${r.paperLeft})`;

                        Notifications.scheduleNotificationAsync({
                            content: {
                                title: alertTitle,
                                body: alertBody,
                                sound: alarmSound ? 'ding.wav' : false,
                                vibrate: alarmVibrate ? [0, 250, 250, 250] : undefined,
                            },
                            trigger: { seconds: 1, channelId: 'daymood-alarms' },
                        });

                        if (alarmSound) {
                            Speech.speak(`${b.name} ${r.room}번방에 ${notifyReason.split('(')[0]} 현상이 발생했습니다.`, { language: 'ko-KR' });
                        }
                    }
                }
            }
            await SecureStore.setItemAsync(`alarmHistory_${wIndex}`, JSON.stringify(alarmHistory));
        } catch (err) {
            console.error("Notification error", err);
        }

        requestWidgetUpdate({
            widgetName: wName,
            renderWidget: () => <Widget branches={branches} hasError={branchHasAnyError} updatedAt={finalData.updatedAt} isStale={isStale} fontSize={fontSize} projectName={finalData?.projectName} />,
        });
    }
}
