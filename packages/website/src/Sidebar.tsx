import React from "react";
import { styled } from "@mui/material/styles";
import Divider from "@mui/material/Divider";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import DifferenceIcon from "@mui/icons-material/Difference";
import GetAppIcon from "@mui/icons-material/GetApp";
import HelpIcon from "@mui/icons-material/Help";
import HomeIcon from "@mui/icons-material/Home";
import NoteAddIcon from "@mui/icons-material/NoteAdd";
import NotesIcon from "@mui/icons-material/Notes";
import ScheduleIcon from "@mui/icons-material/Schedule";
import TwitterIcon from "@mui/icons-material/Twitter";
import { createMemo, getMemoSchedule, getMemoTitle } from "./useMemo";
import type { Memo, MemosAction } from "./useMemo";

const DrawerContainer = styled("div")({
  width: 320,
});

const MemoText = styled(ListItemText)({
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

export interface SidebarProps {
  dispatchMemoId: React.Dispatch<Memo["id"]>;
  dispatchMemos: React.Dispatch<MemosAction>;
  memoId: Memo["id"];
  memos: Memo[];
  onClose?: () => void;
}

const Sidebar: React.FunctionComponent<SidebarProps> = ({
  dispatchMemoId,
  dispatchMemos,
  memoId,
  memos,
  onClose,
}) => {
  const appInstalled = !matchMedia("(display-mode: browser)").matches;

  const handleHomeClick = () => {
    dispatchMemoId("");

    onClose?.();
  };

  const handleAddClick = () => {
    const memo = createMemo();
    dispatchMemos((prevMemos) => [memo, ...prevMemos]);
    dispatchMemoId(memo.id);

    onClose?.();
  };

  const handleMemoClick = (id: Memo["id"]) => {
    dispatchMemoId(id);

    onClose?.();
  };

  return (
    <DrawerContainer>
      <List>
        <ListItem disablePadding>
          <ListItemButton
            onClick={handleHomeClick}
            selected={memos.every(({ id }) => id !== memoId)}
          >
            <ListItemIcon>
              <HomeIcon />
            </ListItemIcon>

            <ListItemText primary="ホーム" />
          </ListItemButton>
        </ListItem>

        <ListItem disablePadding>
          <ListItemButton onClick={handleAddClick}>
            <ListItemIcon data-testid="sidebar-component-add-memo">
              <NoteAddIcon />
            </ListItemIcon>

            <ListItemText primary="メモを追加" />
          </ListItemButton>
        </ListItem>

        {[...memos]
          .sort((a, b) => {
            const aScheduleTime = getMemoSchedule(a)?.getTime() ?? Infinity;
            const bScheduleTime = getMemoSchedule(b)?.getTime() ?? Infinity;
            if (aScheduleTime !== bScheduleTime) {
              return aScheduleTime - bScheduleTime;
            }

            const aUpdatedTime = a.updatedAt
              ? new Date(a.updatedAt).getTime()
              : -Infinity;
            const bUpdatedTime = b.updatedAt
              ? new Date(b.updatedAt).getTime()
              : -Infinity;
            return bUpdatedTime - aUpdatedTime;
          })
          .map((memo) => (
            <ListItem disablePadding key={memo.id}>
              <ListItemButton
                onClick={() => handleMemoClick(memo.id)}
                selected={memo.id === memoId}
              >
                <ListItemIcon>
                  {getMemoSchedule(memo) ? (
                    <ScheduleIcon titleAccess="スケジュール" />
                  ) : (
                    <NotesIcon titleAccess="メモ" />
                  )}
                </ListItemIcon>

                <MemoText primary={getMemoTitle(memo)} />
              </ListItemButton>
            </ListItem>
          ))}
      </List>

      <Divider />

      <List>
        {!appInstalled && (
          <ListItem disablePadding>
            <ListItemButton
              component="a"
              href={
                navigator.platform.toLowerCase().includes("android") ||
                navigator.platform.toLowerCase().includes("linux")
                  ? "https://play.google.com/store/apps/details?id=com.hata6502.kohsei_san.twa"
                  : "https://help.hata6502.com/--64f09e1918f421001cd41ed3"
              }
              rel="noreferrer"
              sx={{ color: "inherit" }}
              target="_blank"
            >
              <ListItemIcon>
                <GetAppIcon />
              </ListItemIcon>

              <ListItemText primary="アプリ版" />
            </ListItemButton>
          </ListItem>
        )}

        <ListItem disablePadding>
          <ListItemButton
            component="a"
            href="https://help.hata6502.com/?q=%E6%A0%A1%E6%AD%A3%E3%81%95%E3%82%93"
            rel="noreferrer"
            sx={{ color: "inherit" }}
            target="_blank"
          >
            <ListItemIcon>
              <HelpIcon />
            </ListItemIcon>

            <ListItemText primary="ヘルプ" />
          </ListItemButton>
        </ListItem>

        <ListItem disablePadding>
          <ListItemButton
            component="a"
            href="https://x.com/hato6502"
            rel="noreferrer"
            sx={{ color: "inherit" }}
            target="_blank"
          >
            <ListItemIcon>
              <TwitterIcon />
            </ListItemIcon>

            <ListItemText primary="Twitter" />
          </ListItemButton>
        </ListItem>

        <ListItem disablePadding>
          <ListItemButton
            component="a"
            href="https://kiyac.app/privacypolicy/1DNh5JzNlQJ0IzixVc2z"
            rel="noreferrer"
            sx={{ color: "inherit" }}
            target="_blank"
          >
            <ListItemText primary="プライバシーポリシー" />
          </ListItemButton>
        </ListItem>
      </List>

      <Divider />

      <List>
        <ListItem disablePadding>
          <ListItemButton
            component="a"
            href="https://diff.hata6502.com/?display=pdf"
            rel="noreferrer"
            sx={{ color: "inherit" }}
            target="_blank"
          >
            <ListItemIcon>
              <DifferenceIcon />
            </ListItemIcon>

            <ListItemText primary="オフラインPDF差分比較ツール" />
          </ListItemButton>
        </ListItem>
      </List>
    </DrawerContainer>
  );
};

export default Sidebar;
