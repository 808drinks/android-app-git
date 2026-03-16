import React from 'react';
import { FlexWidget, TextWidget, ListWidget } from 'react-native-android-widget';

export function Widget({ branches, hasError, updatedAt, statusText, isStale, fontSize = 10, projectName }: { branches: any[], hasError: boolean, updatedAt: string, statusText?: string, isStale?: boolean, fontSize?: number, projectName?: string }) {
    const containerBg = branches.length === 0 ? '#F5F5F5' : '#FFFFFF';
    const headerColor = hasError ? '#D32F2F' : '#333333';

    return (
        <FlexWidget
            style={{
                height: 'match_parent',
                width: 'match_parent',
                backgroundColor: containerBg,
                padding: 16,
                borderRadius: 16,
                flexDirection: 'column',
            }}
        >
            <FlexWidget style={{ flexDirection: 'column', marginBottom: 8 }}>
                <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <TextWidget text={`[${projectName || '데이무드'}] 현황`} style={{ fontSize: Math.min(24, Math.round(fontSize * 1.5)), fontWeight: 'bold', color: isStale ? '#D32F2F' : headerColor, marginRight: 8 }} />
                    </FlexWidget>
                    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: isStale ? '#FFCDD2' : '#00000000', paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4 }} clickAction="REFRESH">
                        {isStale && <TextWidget text="새로고침 👉 " style={{ fontSize: Math.max(12, Math.round(fontSize * 1.5) - 2), color: '#D32F2F', fontWeight: 'bold' }} />}
                        <TextWidget text={updatedAt || '--:--'} style={{ fontSize: Math.max(12, Math.round(fontSize * 1.5) - 2), color: isStale ? '#D32F2F' : '#888888', marginRight: 4, fontWeight: isStale ? 'bold' : 'normal' }} />
                        <TextWidget text="🔄" style={{ fontSize: Math.max(14, Math.round(fontSize * 1.5) - 1) }} />
                    </FlexWidget>
                </FlexWidget>
                {isStale && (
                    <TextWidget text="⚠️ 데이터가 5분 이상 지연되었습니다. 새로고침 버튼을 누르세요!" style={{ color: '#D32F2F', fontSize: Math.max(8, fontSize - 1), fontWeight: 'bold', marginTop: 4 }} />
                )}
            </FlexWidget>

            {branches.length === 0 && !statusText ? (
                <FlexWidget style={{ flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <TextWidget text="위젯은 30분마다 자동 업데이트 되며," style={{ fontSize: fontSize, color: '#333333', fontWeight: 'bold', marginBottom: 4 }} />
                    <TextWidget text="새로고침 버튼을 통해 최신 정보를 볼 수 있습니다." style={{ fontSize: fontSize, color: '#333333', fontWeight: 'bold', marginBottom: 8 }} />
                    <TextWidget text="다만 기계 오류나 용지부족 알람은 실시간으로 연동됩니다!" style={{ fontSize: Math.max(8, fontSize - 1), color: '#D32F2F', fontWeight: 'bold' }} />
                </FlexWidget>
            ) : statusText ? (
                <FlexWidget style={{ flexDirection: 'column', flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    <TextWidget text={statusText} style={{ fontSize: Math.max(10, fontSize), color: '#D32F2F', marginTop: 8 }} />
                </FlexWidget>
            ) : (
                <>
                <ListWidget style={{ width: 'match_parent', height: 'match_parent', flex: 1 }}>
                    {branches.map((b, i) => {
                        return (
                            <FlexWidget key={i} style={{ flexDirection: 'column', marginBottom: 8 }}>
                                <TextWidget text={`[${b.name}]`} style={{ fontSize: Math.max(10, fontSize + 1), color: '#333333', fontWeight: 'bold', marginBottom: 2 }} />
                                {(() => {
                                    const rows: any[][] = [];
                                    let currentRow: any[] = [];
                                    let currentLen = 0;
                                    const MAX_CHARS = 38;

                                    b.rooms.forEach((r: any) => {
                                        let rText = `(${r.room}) ${r.paperLeft.replace('장', '')}장`;
                                        if (r.customErrorMsg) rText += ` (${r.customErrorMsg})`;

                                        if (currentLen + rText.length > MAX_CHARS && currentRow.length > 0) {
                                            rows.push(currentRow);
                                            currentRow = [];
                                            currentLen = 0;
                                        }
                                        currentRow.push(r);
                                        currentLen += rText.length + 3;
                                    });
                                    if (currentRow.length > 0) rows.push(currentRow);

                                    return rows.map((rowChunk, rowIndex) => {
                                        const isLastRow = rowIndex === rows.length - 1;
                                        return (
                                            <FlexWidget key={rowIndex} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                                                {rowChunk.map((r, j) => {
                                                    let rText = `(${r.room}) ${r.paperLeft.replace('장', '')}장`;
                                                    if (r.customErrorMsg) rText += ` (${r.customErrorMsg})`;
                                                    const isLastInChunk = j === rowChunk.length - 1;
                                                    const isLastInBranch = isLastRow && isLastInChunk;

                                                    return (
                                                        <TextWidget
                                                            key={j}
                                                            text={rText + (isLastInBranch ? '' : ' / ')}
                                                            style={{
                                                                fontSize: fontSize,
                                                                color: (r.hasError || r.isBelowThreshold) ? '#FF0000' : '#555555',
                                                                fontWeight: (r.hasError || r.isBelowThreshold) ? 'bold' : 'normal',
                                                                marginRight: 4
                                                            }}
                                                        />
                                                    );
                                                })}
                                            </FlexWidget>
                                        );
                                    });
                                })()}
                            </FlexWidget>
                        );
                    })}
                </ListWidget>

                <FlexWidget
                    style={{
                        flexDirection: 'row',
                        justifyContent: 'center',
                        alignItems: 'center',
                        marginTop: 8,
                        paddingTop: 8,
                        borderTopWidth: 1,
                        borderTopColor: '#EEEEEE',
                        width: 'match_parent'
                    }}
                    clickAction="GOTO_DASHBOARD"
                >
                    <TextWidget
                        text="👉 대시보드 사이트 바로가기 (Click)"
                        style={{
                            fontSize: Math.max(9, fontSize),
                            color: '#1976D2',
                            fontWeight: 'bold'
                        }}
                    />
                </FlexWidget>
                </>
            )}
        </FlexWidget>
    );
}
