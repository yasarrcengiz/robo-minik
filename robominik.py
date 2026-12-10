import os
import math
import time
import wave
import struct
import threading
import winsound
import subprocess
import sys
import ctypes
from pathlib import Path


# ==================================================
# CHAT MODU KONTROLÜ
# ==================================================
#
# Sohbet penceresi açılırken bu dosya --chat ile çalışır.
# Bu durumda Ursina HİÇ yüklenmez.
# Böylece ikinci Ursina penceresi oluşmaz.
# ==================================================

if "--chat" in sys.argv:

    import tkinter as tk
    from tkinter.scrolledtext import ScrolledText
    from queue import Empty, Queue

    from evren import ChatError, answer

    conversation = []
    replies = Queue()
    waiting = False


    CHAT_WINDOW_TITLE = "Robo Minik | Sohbet"

    BG = "#F4F8F5"
    GREEN = "#176B3A"
    GREEN_LIGHT = "#3DDC84"
    WHITE = "#FFFFFF"
    TEXT = "#1E2A22"
    MUTED = "#708078"


    root = tk.Tk()

    root.title(CHAT_WINDOW_TITLE)

    root.geometry("900x720")

    root.minsize(
        680,
        560
    )

    root.configure(
        bg=BG
    )


    # ==================================================
    # BAŞLIK
    # ==================================================

    header = tk.Frame(
        root,
        bg=GREEN,
        height=85
    )

    header.pack(
        fill="x"
    )

    header.pack_propagate(
        False
    )


    title = tk.Label(
        header,
        text="ROBO MINIK",
        bg=GREEN,
        fg=WHITE,
        font=(
            "Segoe UI",
            23,
            "bold"
        )
    )

    title.pack(
        pady=10
    )


    subtitle = tk.Label(
        header,
        text="DOĞA KOLEJİ • SOHBET",
        bg=GREEN,
        fg=GREEN_LIGHT,
        font=(
            "Segoe UI",
            10,
            "bold"
        )
    )

    subtitle.pack(
        pady=(0, 5)
    )


    # ==================================================
    # SOHBET ALANI
    # ==================================================

    chat_frame = tk.Frame(
        root,
        bg=BG,
        padx=18,
        pady=18
    )

    chat_frame.pack(
        fill="both",
        expand=True
    )


    chat = ScrolledText(
        chat_frame,
        wrap="word",
        font=(
            "Segoe UI",
            12
        ),
        bg=WHITE,
        fg=TEXT,
        insertbackground=TEXT,
        relief="flat",
        bd=0,
        padx=18,
        pady=16,
        state="disabled"
    )

    chat.pack(
        fill="both",
        expand=True
    )


    chat.tag_configure(
        "robot",
        foreground=GREEN,
        font=(
            "Segoe UI",
            12,
            "bold"
        )
    )


    chat.tag_configure(
        "student",
        foreground="#2458A6",
        font=(
            "Segoe UI",
            12,
            "bold"
        )
    )


    chat.tag_configure(
        "body",
        foreground=TEXT,
        font=(
            "Segoe UI",
            12
        ),
        spacing3=6
    )


    # ==================================================
    # MESAJ EKLE
    # ==================================================

    def add_message(
        sender,
        message,
        tag
    ):

        chat.configure(
            state="normal"
        )

        chat.insert(
            "end",
            f"{sender}\n",
            tag
        )

        chat.insert(
            "end",
            f"{message}\n\n",
            "body"
        )

        chat.configure(
            state="disabled"
        )

        chat.see(
            "end"
        )


    add_message(
        "Robo Minik",
        (
            "Merhaba! 🤖\n\n"
            "Ben Robo Minik. Sorunu yaz, birlikte keşfedelim!\n"
            "Yanıt için mesajların EVREN'e gönderilir. Kişisel bilgi paylaşma."
        ),
        "robot"
    )


    # ==================================================
    # ALT GİRİŞ ALANI
    # ==================================================

    input_container = tk.Frame(
        root,
        bg=BG
    )

    input_container.pack(
        fill="x",
        padx=18,
        pady=0
    )


    input_text = tk.Text(
        input_container,
        height=4,
        wrap="word",
        font=(
            "Segoe UI",
            12
        ),
        bg=WHITE,
        fg=TEXT,
        insertbackground=TEXT,
        relief="solid",
        bd=1,
        padx=12,
        pady=10
    )

    input_text.pack(
        side="left",
        fill="both",
        expand=True
    )


    # ==================================================
    # MESAJ GÖNDER
    # ==================================================

    def request_answer(messages):
        try:
            replies.put((answer(messages), None))
        except ChatError as error:
            replies.put((None, str(error)))


    def show_answer(question):
        global waiting

        try:
            reply, error = replies.get_nowait()
        except Empty:
            root.after(100, show_answer, question)
            return

        waiting = False
        send_button.configure(state="normal", text="GÖNDER")
        if error:
            add_message("Sistem", error, "robot")
            if not input_text.get("1.0", "end-1c"):
                input_text.insert("1.0", question)
            return

        conversation.extend((
            {"role": "user", "content": question},
            {"role": "assistant", "content": reply},
        ))
        del conversation[:-8]
        add_message("Robo Minik", reply, "robot")


    def send_message(event=None):
        global waiting

        if waiting:
            return "break"

        soru = input_text.get(
            "1.0",
            "end-1c"
        ).strip()


        if not soru:

            return "break"


        add_message(
            "Sen",
            soru,
            "student"
        )


        input_text.delete(
            "1.0",
            "end"
        )


        messages = [*conversation, {"role": "user", "content": soru}]
        waiting = True
        send_button.configure(state="disabled", text="BEKLEYİN…")
        threading.Thread(target=request_answer, args=(messages,), daemon=True).start()
        root.after(100, show_answer, soru)


        return "break"


    send_button = tk.Button(
        input_container,
        text="GÖNDER",
        command=send_message,
        bg=GREEN,
        fg=WHITE,
        activebackground="#21894A",
        activeforeground=WHITE,
        font=(
            "Segoe UI",
            11,
            "bold"
        ),
        relief="flat",
        bd=0,
        padx=20,
        pady=12,
        cursor="hand2"
    )

    send_button.pack(
        side="left",
        padx=(10, 0),
        anchor="s"
    )


    # ==================================================
    # ALT BİLGİ
    # ==================================================

    tip = tk.Label(
        root,
        text=(
            "Enter: alt satır    •    "
            "Ctrl + Enter: gönder"
        ),
        bg=BG,
        fg=MUTED,
        font=(
            "Segoe UI",
            9
        )
    )

    tip.pack(
        pady=10
    )


    # ==================================================
    # CTRL + ENTER = GÖNDER
    # ==================================================

    input_text.bind(
        "<Control-Return>",
        send_message
    )


    input_text.focus_set()


    # ==================================================
    # CHAT BAŞLAT
    # ==================================================

    root.mainloop()

    raise SystemExit


# ==================================================
# BURADAN SONRASI ANA ROBO MINIK PROGRAMI
# ==================================================

from ursina import *


# ==================================================
# DOSYA YOLLARI
# ==================================================

BASE_DIR = Path(
    __file__
).resolve().parent


BACKGROUND_FILE = (
    BASE_DIR /
    "arkaplan.png"
)


ROBOT_FILE = (
    BASE_DIR /
    "robot.png"
)


BODY_FILE = (
    BASE_DIR /
    "robot_govde.png"
)


HAND_FILE = (
    BASE_DIR /
    "robot_el.png"
)


USE_PARTS = (
    BODY_FILE.exists()
    and
    HAND_FILE.exists()
)


if not BACKGROUND_FILE.exists():

    raise FileNotFoundError(
        "arkaplan.png bulunamadı."
    )


if (
    not USE_PARTS
    and
    not ROBOT_FILE.exists()
):

    raise FileNotFoundError(
        "robot.png bulunamadı."
    )


if not USE_PARTS:

    print(
        "[UYARI] robot_govde.png / robot_el.png yok -> "
        "tek parça robot kullanılacak."
    )


# ==================================================
# SES
# ==================================================

SAMPLE_RATE = 44100

is_flying_audio = False


def create_tone(
    name,
    frequency,
    duration,
    volume=0.25,
    second_frequency=None
):

    filepath = BASE_DIR / name


    if filepath.exists():

        return


    sample_count = int(
        SAMPLE_RATE *
        duration
    )


    samples = []


    for i in range(
        sample_count
    ):

        t = (
            i /
            SAMPLE_RATE
        )


        envelope = (
            1.0
            -
            (
                t /
                duration
            )
        )


        cur_freq = frequency


        if second_frequency is not None:

            cur_freq = (
                frequency *
                (
                    1 -
                    t /
                    duration
                )
                +
                second_frequency *
                (
                    t /
                    duration
                )
            )


        value = (
            math.sin(
                2 *
                math.pi *
                cur_freq *
                t
            )
            *
            envelope
            *
            volume
        )


        samples.append(
            int(
                value *
                32767
            )
        )


    with wave.open(
        str(filepath),
        "wb"
    ) as wav_file:

        wav_file.setnchannels(1)

        wav_file.setsampwidth(2)

        wav_file.setframerate(
            SAMPLE_RATE
        )


        for sample in samples:

            wav_file.writeframes(
                struct.pack(
                    "<h",
                    sample
                )
            )


create_tone(
    "step.wav",
    120,
    0.10,
    0.30
)

create_tone(
    "jump.wav",
    420,
    0.22,
    0.25,
    700
)

create_tone(
    "land.wav",
    100,
    0.16,
    0.35,
    70
)

create_tone(
    "wave.wav",
    500,
    0.20,
    0.22,
    750
)

create_tone(
    "flight.wav",
    75,
    0.5,
    0.08,
    110
)


def play_sound(
    name,
    loop=False
):

    global is_flying_audio


    sound_path = str(
        BASE_DIR /
        f"{name}.wav"
    )


    def play():

        try:

            if loop:

                while is_flying_audio:

                    winsound.PlaySound(
                        sound_path,
                        winsound.SND_FILENAME
                    )

            else:

                winsound.PlaySound(
                    sound_path,
                    winsound.SND_FILENAME |
                    winsound.SND_ASYNC
                )

        except Exception:

            pass


    if loop:

        if not is_flying_audio:

            is_flying_audio = True

            threading.Thread(
                target=play,
                daemon=True
            ).start()

    else:

        if is_flying_audio:

            return

        threading.Thread(
            target=play,
            daemon=True
        ).start()


def stop_sound(name):

    global is_flying_audio


    if name == "flight":

        is_flying_audio = False


        try:

            winsound.PlaySound(
                None,
                winsound.SND_PURGE
            )

        except Exception:

            pass


# ==================================================
# URSINA
# ==================================================

app = Ursina()


application.asset_folder = (
    BASE_DIR
)


window.title = (
    "Robo Minik | Doğa Koleji"
)


window.size = (
    1280,
    720
)


window.borderless = False


window.color = color.black


# ==================================================
# KAMERA
# ==================================================

camera.orthographic = True

camera.fov = 12


# ==================================================
# TEXTURE
# ==================================================

def get_texture(path):

    attempts = [

        lambda:
        load_texture(
            path.stem
        ),

        lambda:
        load_texture(
            path.name
        ),

        lambda:
        Texture(
            path
        )

    ]


    for attempt in attempts:

        try:

            texture = attempt()

        except Exception:

            texture = None


        if texture is not None:

            print(
                "[OK] Resim yüklendi:",
                path.name
            )

            return texture


    raise RuntimeError(
        f"Resim yüklenemedi: {path}"
    )


# ==================================================
# ROBOT ÖLÇÜLERİ
# ==================================================

GROUND_Y = -1.8

ROBOT_W = 3.0

ROBOT_H = 3.8

IMG_W = 553

IMG_H = 678

WRIST_PX = (
    70,
    294
)


# ==================================================
# ARKA PLAN
# ==================================================

background = Entity(

    model="quad",

    texture=get_texture(
        BACKGROUND_FILE
    ),

    scale=(
        12 *
        camera.aspect_ratio,
        12
    ),

    position=(
        0,
        0,
        5
    ),

    double_sided=True
)


# ==================================================
# ROBOT
# ==================================================

robot = Entity(

    position=(
        0,
        GROUND_Y,
        0
    )
)


hand_pivot = None


if USE_PARTS:

    body = Entity(

        parent=robot,

        model="quad",

        texture=get_texture(
            BODY_FILE
        ),

        scale=(
            ROBOT_W,
            ROBOT_H
        ),

        double_sided=True
    )


    wx = (

        WRIST_PX[0] /
        IMG_W
        -
        0.5

    ) * ROBOT_W


    wy = (

        0.5
        -
        WRIST_PX[1] /
        IMG_H

    ) * ROBOT_H


    hand_pivot = Entity(

        parent=robot,

        position=(
            wx,
            wy,
            -0.01
        )
    )


    hand = Entity(

        parent=hand_pivot,

        model="quad",

        texture=get_texture(
            HAND_FILE
        ),

        scale=(
            ROBOT_W,
            ROBOT_H
        ),

        position=(
            -wx,
            -wy,
            0
        ),

        double_sided=True
    )


else:

    body = Entity(

        parent=robot,

        model="quad",

        texture=get_texture(
            ROBOT_FILE
        ),

        scale=(
            ROBOT_W,
            ROBOT_H
        ),

        double_sided=True
    )


# ==================================================
# YAZILAR
# ==================================================

title_text = Text(

    text="ROBO MINIK",

    origin=(
        0,
        0
    ),

    scale=2.2,

    position=(
        0,
        0.44
    ),

    color=color.white
)


school_text = Text(

    text="DOĞA KOLEJİ",

    origin=(
        0,
        0
    ),

    scale=1.1,

    position=(
        0,
        0.38
    ),

    color=color.lime
)


flight_text = Text(

    text="",

    position=(
        -0.85,
        0.47
    ),

    origin=(
        -0.5,
        0
    ),

    scale=0.95,

    color=color.yellow
)


hint_text = Text(

    text=(
        "WASD / ok tuşları: hareket   "
        "SPACE: zıpla\n"
        "F: uç   E: selam   Q: dans"
    ),

    position=(
        0.30,
        0.47
    ),

    origin=(
        -0.5,
        0
    ),

    scale=0.8,

    color=color.white
)


# ==================================================
# SOHBETİ AÇ
# ==================================================

CHAT_WINDOW_TITLE = (
    "Robo Minik | Sohbet"
)


chat_process = None


def bring_chat_to_front():

    try:

        hwnd = (
            ctypes.windll.user32.FindWindowW(
                None,
                CHAT_WINDOW_TITLE
            )
        )


        if hwnd:

            ctypes.windll.user32.ShowWindow(
                hwnd,
                9
            )


            ctypes.windll.user32.SetForegroundWindow(
                hwnd
            )


            return True


    except Exception:

        pass


    return False


def open_chat():

    global chat_process


    # ==================================================
    # ZATEN AÇIKSA
    # ==================================================

    if (

        chat_process is not None

        and

        chat_process.poll() is None

    ):

        if bring_chat_to_front():

            return


    # ==================================================
    # TEK DOSYA
    # ==================================================

    try:

        chat_process = subprocess.Popen(

            [

                sys.executable,

                str(
                    Path(__file__).resolve()
                ),

                "--chat"

            ],

            cwd=str(
                BASE_DIR
            )

        )


    except Exception as error:

        print(
            "[HATA] Sohbet açılmadı:",
            error
        )


# ==================================================
# ALT SOHBET KUTUSU
# ==================================================

# Yeşil çerçeve
chat_box_outline = Entity(

    parent=camera.ui,

    model="quad",

    position=(
        -0.08,
        -0.42,
        0.10
    ),

    scale=(
        0.548,
        0.077
    ),

    color=color.hex(
        "#176B3A"
    )
)


# Beyaz alan
chat_box = Button(

    parent=camera.ui,

    model="quad",

    position=(
        -0.08,
        -0.42,
        0
    ),

    scale=(
        0.54,
        0.069
    ),

    color=color.white,

    highlight_color=color.hex(
        "#F4FBF6"
    ),

    pressed_color=color.hex(
        "#E9F6EE"
    ),

    text=(
        "Robo Minik'e bir soru sor..."
    ),

    text_color=color.gray,

    z=0
)


chat_box.on_click = open_chat


# ==================================================
# SOHBETİ AÇ BUTONU
# ==================================================

chat_open_button = Button(

    parent=camera.ui,

    text="SOHBETİ AÇ",

    position=(
        0.26,
        -0.42
    ),

    scale=(
        0.12,
        0.069
    ),

    color=color.hex(
        "#176B3A"
    ),

    highlight_color=color.hex(
        "#21894A"
    ),

    pressed_color=color.hex(
        "#0E542B"
    ),

    text_color=color.white,

    z=0
)


chat_open_button.on_click = open_chat


# ==================================================
# ANİMASYONLAR
# ==================================================

is_wave = False

is_dancing = False


# ==================================================
# SELAM
# ==================================================

def wave_animation():

    global is_wave


    if is_wave:

        return


    is_wave = True


    play_sound(
        "wave"
    )


    target = (

        hand_pivot

        if hand_pivot is not None

        else robot

    )


    amp = (

        28

        if hand_pivot is not None

        else 8

    )


    step = 0.17


    angles = [

        amp,
        -amp,
        amp,
        -amp,
        amp,
        -amp,
        0

    ]


    for i, angle in enumerate(
        angles
    ):

        invoke(

            lambda angle=angle:

            target.animate_rotation_z(
                angle,
                duration=step
            ),

            delay=i * step

        )


    invoke(

        finish_wave,

        delay=(
            len(angles) *
            step
            +
            0.1
        )
    )


def finish_wave():

    global is_wave

    is_wave = False


# ==================================================
# DANS
# ==================================================

def dance_animation():

    global is_dancing


    if is_dancing:

        return


    is_dancing = True


    invoke(

        lambda:

        robot.animate_rotation_z(
            -15,
            duration=0.18
        ),

        delay=0

    )


    invoke(

        lambda:

        robot.animate_rotation_z(
            15,
            duration=0.18
        ),

        delay=0.18

    )


    invoke(

        lambda:

        robot.animate_rotation_z(
            -15,
            duration=0.18
        ),

        delay=0.36

    )


    invoke(

        lambda:

        robot.animate_rotation_z(
            15,
            duration=0.18
        ),

        delay=0.54

    )


    invoke(

        lambda:

        robot.animate_rotation_z(
            0,
            duration=0.20
        ),

        delay=0.72

    )


    invoke(
        finish_dance,
        delay=0.95
    )


def finish_dance():

    global is_dancing

    is_dancing = False


# ==================================================
# HAREKET DEĞİŞKENLERİ
# ==================================================

robot_x = 0

robot_y = GROUND_Y

velocity_y = 0

gravity = 25

jump_power = 10

speed = 7

fly_mode = False

hover_time = 0

walk_timer = 0

step_timer = 0

on_ground = True


# ==================================================
# UÇUŞ
# ==================================================

def toggle_flight():

    global fly_mode

    global velocity_y


    fly_mode = not fly_mode


    velocity_y = 0


    if fly_mode:

        flight_text.text = (
            "UÇUŞ MODU (F: iniş)"
        )


        play_sound(
            "flight",
            loop=True
        )


    else:

        flight_text.text = ""

        stop_sound(
            "flight"
        )


# ==================================================
# TUŞLAR
# ==================================================

def input(key):

    global velocity_y

    global on_ground


    if key == "space":

        if (

            on_ground

            and

            not fly_mode

        ):

            velocity_y = jump_power

            on_ground = False

            play_sound(
                "jump"
            )


    elif key == "f":

        toggle_flight()


    elif key == "e":

        wave_animation()


    elif key == "q":

        dance_animation()


# ==================================================
# UPDATE
# ==================================================

def update():

    global robot_x

    global robot_y

    global velocity_y

    global hover_time

    global walk_timer

    global step_timer

    global on_ground


    dt = time.dt


    # ==================================================
    # SAĞ SOL
    # ==================================================

    move = (

        int(
            bool(
                held_keys["d"]
                or
                held_keys["right arrow"]
            )
        )

        -

        int(
            bool(
                held_keys["a"]
                or
                held_keys["left arrow"]
            )
        )

    )


    # ==================================================
    # YUKARI AŞAĞI
    # ==================================================

    vmove = (

        int(
            bool(
                held_keys["w"]
                or
                held_keys["up arrow"]
            )
        )

        -

        int(
            bool(
                held_keys["s"]
                or
                held_keys["down arrow"]
            )
        )

    )


    # ==================================================
    # YATAY HAREKET
    # ==================================================

    robot_x += (
        move *
        speed *
        dt
    )


    limit = (
        6 *
        camera.aspect_ratio
        -
        1.5
    )


    robot_x = max(

        -limit,

        min(
            limit,
            robot_x
        )
    )


    bob = 0


    # ==================================================
    # DİKEY HAREKET
    # ==================================================

    if vmove != 0:

        robot_y += (
            vmove *
            6 *
            dt
        )


        robot_y = max(

            GROUND_Y,

            min(
                4.0,
                robot_y
            )
        )


        velocity_y = 0


        on_ground = (

            robot_y
            <=
            GROUND_Y + 0.001
        )


    elif fly_mode:

        hover_time += dt


        velocity_y = 0

        on_ground = False


        bob = (

            math.sin(
                hover_time *
                3
            )

            *

            0.12

        )


    else:

        # ==================================================
        # YER ÇEKİMİ
        # ==================================================

        velocity_y -= (
            gravity *
            dt
        )


        robot_y += (
            velocity_y *
            dt
        )


        if robot_y <= GROUND_Y:

            if (

                not on_ground

                and

                velocity_y < -3

            ):

                play_sound(
                    "land"
                )


            robot_y = GROUND_Y

            velocity_y = 0

            on_ground = True


        else:

            on_ground = False


        # ==================================================
        # YÜRÜME
        # ==================================================

        if (

            on_ground

            and

            move != 0

        ):

            walk_timer += dt

            step_timer -= dt


            if step_timer <= 0:

                play_sound(
                    "step"
                )


                step_timer = 0.28


            bob = (

                abs(
                    math.sin(
                        walk_timer *
                        10
                    )
                )

                *

                0.08

            )


        else:

            step_timer = 0


    # ==================================================
    # ROBOT KONUMU
    # ==================================================

    robot.position = (

        robot_x,

        robot_y + bob,

        0

    )


# ==================================================
# BAŞLAT
# ==================================================

app.run()